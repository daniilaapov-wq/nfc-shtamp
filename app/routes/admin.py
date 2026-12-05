import os
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, Form, Request
from fastapi.responses import RedirectResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import StampToken, User, utcnow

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
    users = db.query(User).order_by(User.created_at.desc()).all()
    tokens = (
        db.query(StampToken)
        .order_by(StampToken.created_at.desc())
        .limit(50)
        .all()
    )
    return templates.TemplateResponse(
        request,
        "admin.html",
        {"users": users, "tokens": tokens},
    )


@router.post("/admin/orders")
def create_order(
    request: Request,
    user_email: str = Form(...),
    stamps: int = Form(1),
    ttl_hours: int = Form(168),
    db: Session = Depends(get_db),
):
    if not _is_admin(request):
        return RedirectResponse("/admin/login", status_code=303)

    user = db.query(User).filter(User.email == user_email).first()
    if not user:
        users = db.query(User).all()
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
                "users": users,
                "tokens": tokens,
                "error": f"Пользователь {user_email} не найден",
            },
            status_code=400,
        )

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