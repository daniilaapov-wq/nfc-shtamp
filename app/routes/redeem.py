from fastapi import APIRouter, Depends, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import update
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import StampToken, User, utcnow

router = APIRouter()


@router.get("/redeem/{token}")
def redeem(token: str, request: Request, db: Session = Depends(get_db)):
    now = utcnow()

    token_obj = db.query(StampToken).filter(StampToken.token == token).first()
    if not token_obj:
        return RedirectResponse("/account?redeem=not_found", status_code=303)

    if token_obj.status == "used":
        return RedirectResponse("/account?redeem=already_used", status_code=303)

    if token_obj.expires_at <= now:
        return RedirectResponse("/account?redeem=expired", status_code=303)

    # Атомарно: сработает только если токен всё ещё active и не протух
    ip = request.client.host if request.client else None
    result = db.execute(
        update(StampToken)
        .where(
            StampToken.token == token,
            StampToken.status == "active",
            StampToken.expires_at > now,
        )
        .values(status="used", used_at=now, used_ip=ip)
    )

    if result.rowcount == 0:
        db.rollback()
        return RedirectResponse("/account?redeem=already_used", status_code=303)

    db.execute(
        update(User).where(User.id == token_obj.user_id)
        .values(total_stamps=User.total_stamps + token_obj.stamps_amount)
    )
    db.commit()

    request.session["nfc_award"] = {
        "user_id": token_obj.user_id,
        "quantity": token_obj.stamps_amount,
    }
    return RedirectResponse(
        f"/account?redeem=ok&amount={token_obj.stamps_amount}"
        f"&credited_to={token_obj.user_id}",
        status_code=303,
    )
