"""Tiered Gemini multimodal parser (3.5-flash-lite primary -> 3.8-flash fallback)."""

from __future__ import annotations

import asyncio
import json
import re
from decimal import Decimal
from typing import Literal

from app.config import settings
from app.schemas.ingest import GeminiExtractionResponse, RawParsedItem, to_money

CONFIDENCE_THRESHOLD = 0.82

MERCHANT_SYSTEM_PROMPT = """You are an expert Indian kirana store assistant.
Extract inventory items from distributor bills (printed or handwritten) or merchant voice notes in Tamil, Tanglish, or English.
Return strict JSON matching the schema:
{
  "items": [
    {
      "raw_text": "exact phrase or line from input",
      "item_name_en": "standardized English product name",
      "quantity": 1.0,
      "unit": "kg | L | pcs | pack",
      "price_inr": 60.0,
      "action": "RESTOCK | OUT_OF_STOCK",
      "confidence": 0.94
    }
  ]
}
Rules:
- If the merchant says an item is finished/out of stock (e.g. "stock theernthuduchu", "illai", "out of stock"), set action="OUT_OF_STOCK" and quantity=0.01 (or minimal) — wait: quantity must be > 0, so use 1.0 for OUT_OF_STOCK.
- Lower confidence (< 0.82) whenever handwriting is smudged, price is ambiguous, or audio is noisy.
"""

HOUSEHOLD_SYSTEM_PROMPT = """You are an expert Indian kirana shopping assistant.
Extract household grocery order items from a handwritten parchi (list) or Tamil/Tanglish/English voice note.
Return strict JSON matching the schema with action="ORDER".
Lower confidence (< 0.82) whenever handwriting or quantity is unclear.
"""


def _build_demo_fallback_items(
    mode: Literal["merchant", "household"],
    transcript: str | None = None,
) -> list[RawParsedItem]:
    """Deterministic fallback parser when GEMINI_API_KEY is not configured (offline/demo mode)."""
    text = (transcript or "").strip()
    if text:
        items: list[RawParsedItem] = []
        # Split on comma, newline, or period for simple multi-item demo transcripts
        parts = [p.strip() for p in re.split(r"[,\n.]+", text) if p.strip()]
        for part in parts:
            lower = part.lower()
            is_oos = any(k in lower for k in ("theernthuduchu", "out of stock", "illai", "finished"))
            qty_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:kg|kilo|l|litre|liter|pcs|pack)?", lower)
            qty = to_money(qty_match.group(1)) if qty_match else Decimal("1.00")
            if qty <= Decimal("0.00"):
                qty = Decimal("1.00")

            unit: Literal["kg", "L", "pcs", "pack"] = "pcs"
            if any(u in lower for u in ("kg", "kilo")):
                unit = "kg"
            elif any(u in lower for u in ("litre", "liter", "1l", " l ")):
                unit = "L"
            elif "pack" in lower:
                unit = "pack"

            # Heuristic confidence: short/ambiguous phrases get < 0.82 to showcase Amber Gate
            confidence = 0.76 if len(part.split()) <= 2 else 0.92
            price = Decimal("92.00") if "dal" in lower else Decimal("60.00")
            action: Literal["RESTOCK", "OUT_OF_STOCK", "ORDER"] = (
                "ORDER" if mode == "household" else ("OUT_OF_STOCK" if is_oos else "RESTOCK")
            )
            items.append(
                RawParsedItem(
                    raw_text=part,
                    item_name_en=part,
                    quantity=qty,
                    unit=unit,
                    price_inr=price,
                    action=action,
                    confidence=confidence,
                )
            )
        if items:
            return items

    if mode == "household":
        return [
            RawParsedItem(
                raw_text="Aavin milk 1L",
                item_name_en="Aavin Full Cream Milk 1L",
                quantity=Decimal("1.00"),
                unit="L",
                price_inr=Decimal("60.00"),
                action="ORDER",
                confidence=0.95,
            ),
            RawParsedItem(
                raw_text="Toor dal 1kg",
                item_name_en="Toor Dal 1kg",
                quantity=Decimal("1.00"),
                unit="kg",
                price_inr=Decimal("165.00"),
                action="ORDER",
                confidence=0.91,
            ),
        ]

    return [
        RawParsedItem(
            raw_text="Toor dal 20kg @ 92",
            item_name_en="Toor Dal 1kg",
            quantity=Decimal("20.00"),
            unit="kg",
            price_inr=Decimal("92.00"),
            action="RESTOCK",
            confidence=0.94,
        ),
        RawParsedItem(
            raw_text="Gold Winner 1L ?",
            item_name_en="Gold Winner Refined Sunflower Oil 1L",
            quantity=Decimal("10.00"),
            unit="L",
            price_inr=Decimal("158.00"),
            action="RESTOCK",
            confidence=0.74,
        ),
    ]


class TieredGeminiParser:
    """Runs gemini-3.5-flash-lite first and escalates to gemini-3.8-flash if any confidence < 0.82."""

    def __init__(self, api_key: str | None = None) -> None:
        self.api_key = api_key if api_key is not None else settings.gemini_api_key
        self.fast_model = settings.gemini_fast_model
        self.fallback_model = settings.gemini_fallback_model

    def _call_model(
        self,
        model_name: str,
        mode: Literal["merchant", "household"],
        media_bytes: bytes | None,
        mime_type: str | None,
        transcript: str | None,
    ) -> GeminiExtractionResponse:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=self.api_key)
        system_instruction = (
            MERCHANT_SYSTEM_PROMPT if mode == "merchant" else HOUSEHOLD_SYSTEM_PROMPT
        )

        contents: list[object] = []
        if media_bytes and mime_type:
            contents.append(types.Part.from_bytes(data=media_bytes, mime_type=mime_type))
        if transcript:
            contents.append(f"Transcript/Text: {transcript}")
        if not contents:
            contents.append("Extract all grocery items.")

        response = client.models.generate_content(
            model=model_name,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=GeminiExtractionResponse,
                temperature=0.1,
            ),
        )
        raw_json = response.text or '{"items": []}'
        return GeminiExtractionResponse.model_validate(json.loads(raw_json))

    async def parse(
        self,
        mode: Literal["merchant", "household"],
        media_bytes: bytes | None = None,
        mime_type: str | None = None,
        transcript: str | None = None,
    ) -> tuple[list[RawParsedItem], bool, str]:
        """Return (items, used_fallback_model, model_used)."""
        if not self.api_key:
            items = _build_demo_fallback_items(mode=mode, transcript=transcript)
            needs_fallback = any(item.confidence < CONFIDENCE_THRESHOLD for item in items)
            model_used = self.fallback_model if needs_fallback else self.fast_model
            return items, needs_fallback, model_used

        primary = await asyncio.to_thread(
            self._call_model,
            model_name=self.fast_model,
            mode=mode,
            media_bytes=media_bytes,
            mime_type=mime_type,
            transcript=transcript,
        )

        has_low_confidence = (
            len(primary.items) == 0
            or any(item.confidence < CONFIDENCE_THRESHOLD for item in primary.items)
        )
        if not has_low_confidence:
            return primary.items, False, self.fast_model

        fallback = await asyncio.to_thread(
            self._call_model,
            model_name=self.fallback_model,
            mode=mode,
            media_bytes=media_bytes,
            mime_type=mime_type,
            transcript=transcript,
        )
        return fallback.items, True, self.fallback_model
