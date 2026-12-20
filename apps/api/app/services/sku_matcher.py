"""Master SKU fuzzy matcher using PostgreSQL pg_trgm (with offline trigram fallback)."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from app.config import settings
from app.schemas.ingest import MatchedSKU, to_money

SEED_JSON_PATH = Path(__file__).resolve().parent.parent / "data" / "chennai_cluster_seed.json"
SIMILARITY_THRESHOLD = 0.35


def _trigrams(text: str) -> set[str]:
    """Generate PostgreSQL pg_trgm-style trigrams for a string."""
    cleaned = re.sub(r"\s+", " ", text.strip().lower())
    if not cleaned:
        return set()
    padded = f"  {cleaned} "
    return {padded[i : i + 3] for i in range(len(padded) - 2)}


def trigram_similarity(a: str, b: str) -> float:
    """Compute Jaccard similarity of 3-character trigrams (0.0 to 1.0)."""
    ta = _trigrams(a)
    tb = _trigrams(b)
    if not ta or not tb:
        return 0.0
    union = ta | tb
    if not union:
        return 0.0
    return len(ta & tb) / len(union)


class SKUMatcher:
    """Matches extracted item text against Master Indian FMCG SKUs."""

    def __init__(self, database_url: str | None = None) -> None:
        self.database_url = database_url if database_url is not None else settings.database_url
        self._cached_skus: list[dict[str, Any]] | None = None

    def _load_seed_skus(self) -> list[dict[str, Any]]:
        if self._cached_skus is None:
            if SEED_JSON_PATH.exists():
                data = json.loads(SEED_JSON_PATH.read_text(encoding="utf-8"))
                self._cached_skus = data.get("master_skus", [])
            else:
                self._cached_skus = []
        return self._cached_skus

    async def match_sku(self, query_text: str, limit: int = 5) -> list[MatchedSKU]:
        """Return top matching Master SKUs using pg_trgm or local trigram fallback."""
        cleaned = query_text.strip()
        if not cleaned:
            return []

        if self.database_url:
            return await self._match_postgres(cleaned, limit)
        return self._match_local(cleaned, limit)

    async def _match_postgres(self, query_text: str, limit: int) -> list[MatchedSKU]:
        import asyncpg

        conn = await asyncpg.connect(self.database_url)
        try:
            rows = await conn.fetch(
                "SELECT * FROM match_master_skus($1, $2)",
                query_text,
                limit,
            )
            return [
                MatchedSKU(
                    sku_id=str(row["id"]),
                    canonical_name=row["canonical_name"],
                    brand=row["brand"],
                    category=row["category"],
                    unit_size=row["unit_size"],
                    mrp=to_money(row["mrp"]),
                    wholesale_est=to_money(row["wholesale_est"]),
                    similarity=round(float(row["sim"]), 4),
                )
                for row in rows
            ]
        finally:
            await conn.close()

    def _match_local(self, query_text: str, limit: int) -> list[MatchedSKU]:
        q_lower = query_text.lower()
        scored: list[tuple[float, dict[str, Any]]] = []

        for sku in self._load_seed_skus():
            canonical = sku["canonical_name"]
            sim = trigram_similarity(q_lower, canonical)

            # Check Tamil/Tanglish/English aliases
            alias_hit = False
            for alias in sku.get("aliases", []):
                alias_lower = alias.lower()
                if alias_lower == q_lower or alias_lower in q_lower or q_lower in alias_lower:
                    alias_hit = True
                    sim = max(sim, 0.78)
                else:
                    sim = max(sim, trigram_similarity(q_lower, alias_lower))

            if sim > SIMILARITY_THRESHOLD or alias_hit:
                scored.append((sim, sku))

        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [
            MatchedSKU(
                sku_id=sku["id"],
                canonical_name=sku["canonical_name"],
                brand=sku["brand"],
                category=sku["category"],
                unit_size=sku["unit_size"],
                mrp=to_money(sku["mrp"]),
                wholesale_est=to_money(sku["wholesale_est"]),
                similarity=round(min(sim, 1.0), 4),
            )
            for sim, sku in scored[:limit]
        ]
