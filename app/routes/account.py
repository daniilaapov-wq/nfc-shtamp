from urllib.parse import quote

from fastapi import APIRouter, Depends, Request
from fastapi.responses import RedirectResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy import Integer, literal, select, union_all
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import DrinkGift, NfcStationToken, StampToken, User
from ..rewards import PAID_DRINKS_PER_GIFT, get_rewards

router = APIRouter()
templates = Jinja2Templates(directory="app/templates")


@router.get("/notifications")
@router.get("/profile")
@router.get("/account")
def account(request: Request, db: Session = Depends(get_db)):
    user_id = request.session.get("user_id")
    if not user_id:
        next_url = request.url.path
        if request.url.query:
            next_url += "?" + request.url.query
        return RedirectResponse(f"/login?next={quote(next_url)}", status_code=303)

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        request.session.clear()
        return RedirectResponse("/login", status_code=303)

    rewards = get_rewards(db, user)
    if request.url.path == "/profile":
        return templates.TemplateResponse(request, "profile.html", {"user": user, "rewards": rewards})
    if request.url.path == "/notifications":
        return templates.TemplateResponse(
            request, "notifications.html",
            {"events": _loyalty_events(db, user.id), "available_gifts": rewards.available},
        )

    redeem = request.query_params.get("redeem")
    return templates.TemplateResponse(
        request,
        "account.html",
        {
            "user": user,
            "rewards": rewards,
            "paid_per_gift": PAID_DRINKS_PER_GIFT,
            "redeem": redeem,
            "nfc_award": request.session.pop("nfc_award", None) if redeem == "ok" else None,
        },
    )


def _loyalty_events(db: Session, user_id: str):
    purchases = select(StampToken.used_at.label("occurred_at"), StampToken.stamps_amount.label("quantity")).where(
        StampToken.user_id == user_id, StampToken.status == "used", StampToken.used_at.is_not(None),
    )
    gifts = select(DrinkGift.issued_at.label("occurred_at"), literal(None, Integer).label("quantity")).where(
        DrinkGift.user_id == user_id,
    )
    nfc_stamps = select(NfcStationToken.used_at.label("occurred_at"), literal(1, Integer).label("quantity")).where(
        NfcStationToken.used_by_id == user_id, NfcStationToken.status == "used",
    )
    events = union_all(purchases, gifts, nfc_stamps).subquery()
    return db.execute(select(events).order_by(events.c.occurred_at.desc()).limit(30)).all()
