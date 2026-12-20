"""Meta WhatsApp Cloud API single Utility receipt sender (Channel-Per-Job Cost Firewall)."""

from __future__ import annotations

import logging
from decimal import Decimal

import httpx

from app.config import settings

logger = logging.getLogger(__name__)


async def send_utility_delivery_receipt(
    customer_phone: str,
    shop_name: str,
    order_id: str,
    total_amount: Decimal,
    payment_mode: str,
) -> tuple[bool, str, str]:
    """Send exactly 1 consolidated Utility receipt per delivered order.

    Returns (sent_ok, mode ['LIVE' | 'SANDBOX'], preview_text).
    Never builds interactive chat flows inside WhatsApp.
    """
    short_id = order_id[:8].upper()
    preview = (
        f"KiranaPulse Receipt #{short_id} | {shop_name}: "
        f"Order delivered. Total ₹{total_amount:.2f} via {payment_mode}. "
        f"Thank you for shopping local!"
    )

    phone_id = settings.whatsapp_phone_number_id.strip()
    token = settings.whatsapp_access_token.strip()
    if not phone_id or not token:
        logger.info("WhatsApp SANDBOX receipt -> %s: %s", customer_phone, preview)
        return True, "SANDBOX", preview

    url = f"https://graph.facebook.com/v21.0/{phone_id}/messages"
    payload = {
        "messaging_product": "whatsapp",
        "to": customer_phone.lstrip("+"),
        "type": "template",
        "template": {
            "name": "kiranapulse_delivery_receipt",
            "language": {"code": "en"},
            "components": [
                {
                    "type": "body",
                    "parameters": [
                        {"type": "text", "text": shop_name},
                        {"type": "text", "text": short_id},
                        {"type": "text", "text": f"{total_amount:.2f}"},
                        {"type": "text", "text": payment_mode},
                    ],
                }
            ],
        },
    }
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, json=payload, headers=headers)
            resp.raise_for_status()
        return True, "LIVE", preview
    except Exception as exc:  # pragma: no cover - network fallback
        logger.warning("WhatsApp LIVE send failed (%s); falling back to SANDBOX log", exc)
        return False, "SANDBOX", preview
