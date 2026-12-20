"""Tests for Meta WhatsApp Cloud API webhook verification and HMAC validation."""

from __future__ import annotations

import hashlib
import hmac
import json

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


def test_whatsapp_webhook_verification_challenge(monkeypatch) -> None:
    monkeypatch.setattr(settings, "whatsapp_verify_token", "kp-verify-secret")
    client = TestClient(app)

    ok = client.get(
        "/api/v1/webhooks/whatsapp",
        params={
            "hub.mode": "subscribe",
            "hub.verify_token": "kp-verify-secret",
            "hub.challenge": "123456789",
        },
    )
    assert ok.status_code == 200
    assert ok.text == "123456789"

    bad = client.get(
        "/api/v1/webhooks/whatsapp",
        params={
            "hub.mode": "subscribe",
            "hub.verify_token": "wrong-token",
            "hub.challenge": "123456789",
        },
    )
    assert bad.status_code == 403


def test_whatsapp_webhook_hmac_validation_and_media_ingest(monkeypatch) -> None:
    secret = "test-wa-app-secret"
    monkeypatch.setattr(settings, "whatsapp_app_secret", secret)
    client = TestClient(app)

    payload = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "messages": [
                                {
                                    "id": "wamid.001",
                                    "from": "919840100001",
                                    "type": "image",
                                    "image": {
                                        "id": "media-123",
                                        "mime_type": "image/jpeg",
                                        "sha256": "abc123",
                                    },
                                }
                            ]
                        }
                    }
                ]
            }
        ]
    }
    raw = json.dumps(payload).encode("utf-8")
    sig = "sha256=" + hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).hexdigest()

    # Invalid signature must be rejected
    bad_resp = client.post(
        "/api/v1/webhooks/whatsapp",
        content=raw,
        headers={"X-Hub-Signature-256": "sha256=deadbeef", "Content-Type": "application/json"},
    )
    assert bad_resp.status_code == 403

    # Valid signature must succeed and extract media metadata
    ok_resp = client.post(
        "/api/v1/webhooks/whatsapp",
        content=raw,
        headers={"X-Hub-Signature-256": sig, "Content-Type": "application/json"},
    )
    assert ok_resp.status_code == 200
    data = ok_resp.json()
    assert data["status"] == "received"
    assert data["count"] == 1
    assert data["media_items"][0]["media_id"] == "media-123"
    assert data["media_items"][0]["type"] == "image"
