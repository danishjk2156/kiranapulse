"""Meta WhatsApp Cloud API inbound webhook router (/api/v1/webhooks/*)."""

from __future__ import annotations

import hashlib
import hmac
import json
from typing import Any

from fastapi import APIRouter, Header, Query, Request
from fastapi.responses import PlainTextResponse

from app.config import settings
from app.routers.ingest import APIError

router = APIRouter(prefix="/webhooks", tags=["webhooks"])


def verify_whatsapp_signature(raw_body: bytes, signature_header: str | None, secret: str) -> bool:
    """Validate X-Hub-Signature-256 HMAC-SHA256 header."""
    if not signature_header or not signature_header.startswith("sha256="):
        return False
    expected = "sha256=" + hmac.new(
        secret.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature_header)


@router.get("/whatsapp")
async def verify_whatsapp_webhook(
    hub_mode: str = Query(default="", alias="hub.mode"),
    hub_verify_token: str = Query(default="", alias="hub.verify_token"),
    hub_challenge: str = Query(default="", alias="hub.challenge"),
) -> PlainTextResponse:
    """Handle Meta WhatsApp Cloud API webhook verification challenge."""
    expected_token = settings.whatsapp_verify_token.strip()
    if (
        hub_mode == "subscribe"
        and expected_token
        and hmac.compare_digest(hub_verify_token, expected_token)
    ):
        return PlainTextResponse(content=hub_challenge, status_code=200)
    raise APIError(403, "WEBHOOK_VERIFICATION_FAILED", "Invalid WhatsApp verify token")


@router.post("/whatsapp")
async def ingest_whatsapp_webhook(
    request: Request,
    x_hub_signature_256: str | None = Header(default=None, alias="X-Hub-Signature-256"),
) -> dict[str, Any]:
    """Validate HMAC-SHA256 signature (when configured) and ingest inbound media metadata."""
    raw_body = await request.body()
    secret = settings.whatsapp_app_secret.strip()
    if secret and not verify_whatsapp_signature(raw_body, x_hub_signature_256, secret):
        raise APIError(
            403,
            "INVALID_WEBHOOK_SIGNATURE",
            "Missing or invalid X-Hub-Signature-256 header",
        )

    try:
        payload = json.loads(raw_body.decode("utf-8") or "{}")
    except json.JSONDecodeError as exc:
        raise APIError(400, "INVALID_JSON", "Malformed webhook JSON payload") from exc

    media_items: list[dict[str, Any]] = []
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            for msg in value.get("messages", []):
                msg_type = msg.get("type")
                if msg_type in ("image", "audio", "voice", "document"):
                    media_obj = msg.get(msg_type, {})
                    media_items.append(
                        {
                            "message_id": msg.get("id"),
                            "from": msg.get("from"),
                            "type": msg_type,
                            "media_id": media_obj.get("id"),
                            "mime_type": media_obj.get("mime_type"),
                            "sha256": media_obj.get("sha256"),
                        }
                    )

    return {
        "status": "received",
        "count": len(media_items),
        "media_items": media_items,
    }
