import os
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, Form, HTTPException, Request
from fastapi.responses import RedirectResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import StampToken, User, Venue, utcnow
from ..rewards import MAX_GIFT_NUMBER, customers_with_rewards, issue_gift

router = APIRouter()
templates = Jinja2Templates(directory="app/templates")

ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "admin")


def _is_admin(request: Request) -> bool:
    return bool(request.session.get("is_admin"))


@router.get("/admin/login")
def admin_login_form(request: Request):
    return templates.TemplateResponse(request, "admin_login.html", {})


@router.post("/admin/login")
def admin_login(request: Request, password: str = Form(...)):
    if password != ADMIN_PASSWORD:
        return templates.TemplateResponse(
            request,
            "admin_login.html",
            {"error": "Неверный пароль"},
            status_code=400,
        )
    request.session["is_admin"] = True
    return RedirectResponse("/admin", status_code=303)


@router.get("/admin")
def admin_dashboard(request: Request, db: Session = Depends(get_db)):
    if not _is_admin(request):
        return RedirectResponse("/admin/login", status_code=303)
    return _dashboard_response(request, db)


def _dashboard_response(request: Request, db: Session, error: str | None = None):
    tokens = (
        db.query(StampToken)
        .order_by(StampToken.created_at.desc())
        .limit(50)
        .all()
    )
    return templates.TemplateResponse(
        request,
        "admin.html",
        {
            "customers": customers_with_rewards(db),
            "tokens": tokens,
            "error": error,
        },
        status_code=400 if error else 200,
    )


@router.post("/admin/gifts")
def redeem_gift(
    request: Request,
    user_id: str = Form(...),
    number: int = Form(..., ge=1, le=MAX_GIFT_NUMBER),
    db: Session = Depends(get_db),
):
    if not _is_admin(request):
        return RedirectResponse("/admin/login", status_code=303)
    status = "issued" if issue_gift(db, user_id, number) else "unavailable"
    return RedirectResponse(f"/admin?gift={status}", status_code=303)


@router.get("/admin/venues")
def admin_venues(request: Request, db: Session = Depends(get_db)):
    if not _is_admin(request):
        return RedirectResponse("/admin/login", status_code=303)
    venues = db.scalars(select(Venue).order_by(Venue.enabled.desc(), Venue.name, Venue.address)).all()
    return templates.TemplateResponse(request, "admin_venues.html", {"venues": venues})


@router.post("/admin/venues")
def add_venue(
    request: Request,
    name: str = Form(..., min_length=1, max_length=100),
    address: str = Form(..., min_length=1, max_length=240),
    latitude: float = Form(..., ge=-85, le=85),
    longitude: float = Form(..., ge=-180, le=180),
    db: Session = Depends(get_db),
):
    if not _is_admin(request):
        return RedirectResponse("/admin/login", status_code=303)
    if not name.strip() or not address.strip():
        raise HTTPException(422, "Укажите название и адрес заведения")
    db.add(Venue(name=name.strip(), address=address.strip(), latitude=latitude, longitude=longitude))
    db.commit()
    return RedirectResponse("/admin/venues", status_code=303)


@router.post("/admin/venues/{venue_id}/visibility")
def set_venue_visibility(
    request: Request, venue_id: str, enabled: bool = Form(...), db: Session = Depends(get_db),
):
    if not _is_admin(request):
        return RedirectResponse("/admin/login", status_code=303)
    venue = db.get(Venue, venue_id)
    if venue is None:
        raise HTTPException(404, "Заведение не найдено")
    venue.enabled = enabled
    db.commit()
    return RedirectResponse("/admin/venues", status_code=303)


@router.post("/admin/orders")
def create_order(
    request: Request,
    user_email: str = Form(...),
    stamps: int = Form(1, ge=1, le=100),
    ttl_hours: int = Form(168, ge=1),
    db: Session = Depends(get_db),
):
    if not _is_admin(request):
        return RedirectResponse("/admin/login", status_code=303)

    user = db.query(User).filter(User.email == user_email).first()
    if not user:
        return _dashboard_response(request, db, f"Клиент {user_email} не найден")

    token = secrets.token_urlsafe(32)
    order_id = f"order-{secrets.token_hex(4)}"
    st = StampToken(
        token=token,
        user_id=user.id,
        order_id=order_id,
        stamps_amount=stamps,
        expires_at=utcnow() + timedelta(hours=ttl_hours),
    )
    db.add(st)
    db.commit()

    return RedirectResponse(f"/admin?created={token}", status_code=303)
