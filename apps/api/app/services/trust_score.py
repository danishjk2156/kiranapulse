"""Kirana Cashflow Trust Score (300-900) calculator."""

from __future__ import annotations

from decimal import Decimal


def calculate_trust_score(
    verified_gmv_inr: Decimal,
    khata_recovery_rate: float,
    dispute_free_ratio: float = 1.0,
) -> int:
    """Compute Trust Score in [300, 900] from GMV, khata recovery, and dispute-free ratio."""
    # Normalize GMV up to ₹100,000/month -> 0..1
    gmv_norm = min(float(verified_gmv_inr) / 100_000.0, 1.0)
    recovery_norm = max(0.0, min(khata_recovery_rate, 1.0))
    dispute_norm = max(0.0, min(dispute_free_ratio, 1.0))

    weighted = (0.35 * gmv_norm) + (0.45 * recovery_norm) + (0.20 * dispute_norm)
    score = round(300 + (600 * weighted))
    return max(300, min(900, score))
