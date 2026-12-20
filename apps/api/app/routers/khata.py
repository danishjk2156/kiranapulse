"""ACID Khata repayment router (/api/v1/khata/*)."""

from __future__ import annotations

from fastapi import APIRouter

from app.schemas.orders import KhataRepayRequest, KhataRepayResponse
from app.services.orders_repo import OrdersRepository

router = APIRouter(prefix="/khata", tags=["khata"])


@router.post("/{account_id}/repay", response_model=KhataRepayResponse)
async def repay_khata(account_id: str, payload: KhataRepayRequest) -> KhataRepayResponse:
    """Log CREDIT entry in khata_ledger, update balance, and recalculate Trust Score."""
    repo = OrdersRepository()
    return await repo.repay_khata(
        account_id=account_id,
        amount=payload.amount,
        upi_ref=payload.upi_ref,
    )
