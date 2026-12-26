import os
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import update
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import NfcStationToken, StampToken, User, utcnow

router = APIRouter()


def _active_station_token(db: Session) -> NfcStationToken:
    token = db.query(NfcStationToken).filter(NfcStationToken.status == "active").first()
    if token is None:
        token = NfcStationToken(token=secrets.token_urlsafe(24))
        db.add(token)
        db.commit()
    return token


@router.get("/api/station/link")
def station_link(request: Request, db: Session = Depends(get_db)):
    expected_key = os.environ.get("NFC_STATION_KEY", "")
    if not expected_key or request.headers.get("x-station-key") != expected_key:
        raise HTTPException(status_code=401, detail="Station authentication failed")
    token = _active_station_token(db)
    base_url = os.environ.get("PUBLIC_BASE_URL", str(request.base_url).rstrip("/"))
    response = JSONResponse({"url": f"{base_url}/redeem/{token.token}"})
    response.headers["Cache-Control"] = "no-store"
    return response


@router.get("/redeem/{token}")
def redeem(token: str, request: Request, db: Session = Depends(get_db)):
    station_token = db.get(NfcStationToken, token)
    if station_token is not None:
        user_id = request.session.get("user_id")
        if not user_id or db.get(User, user_id) is None:
            return RedirectResponse(f"/login?next=/redeem/{token}", status_code=303)

        now = utcnow()
        result = db.execute(
            update(NfcStationToken)
            .where(NfcStationToken.token == token, NfcStationToken.status == "active")
            .values(status="used", used_by_id=user_id, used_at=now)
        )
        if result.rowcount == 0:
            db.rollback()
            return RedirectResponse("/account?redeem=already_used", status_code=303)

        db.execute(update(User).where(User.id == user_id).values(total_stamps=User.total_stamps + 1))
        db.add(NfcStationToken(token=secrets.token_urlsafe(24)))
        db.commit()
        request.session["nfc_award"] = {"user_id": user_id, "quantity": 1}
        return RedirectResponse("/account?redeem=ok&amount=1", status_code=303)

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
