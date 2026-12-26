from fastapi import APIRouter, Depends, Form, Request
from fastapi.responses import RedirectResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session

from ..auth import hash_password, verify_password
from ..database import get_db
from ..models import User

router = APIRouter()
templates = Jinja2Templates(directory="app/templates")


def _safe_next(value: str | None) -> str:
    if value and value.startswith("/") and not value.startswith("//") and "\\" not in value:
        return value
    return "/account"


@router.get("/login")
def login_form(request: Request):
    nxt = _safe_next(request.query_params.get("next"))
    return templates.TemplateResponse(
        request, "login.html", {"next": nxt}
    )


@router.post("/login")
def login(
    request: Request,
    email: str = Form(...),
    password: str = Form(...),
    next: str = Form("/account"),
    db: Session = Depends(get_db),
):
    next = _safe_next(next)
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(password, user.password_hash):
        return templates.TemplateResponse(
            request,
            "login.html",
            {"error": "Неверный email или пароль", "next": next},
            status_code=400,
        )
    request.session["user_id"] = user.id
    return RedirectResponse(next, status_code=303)


@router.get("/register")
def register_form(request: Request):
    nxt = _safe_next(request.query_params.get("next"))
    return templates.TemplateResponse(request, "register.html", {"next": nxt})


@router.post("/register")
def register(
    request: Request,
    email: str = Form(...),
    password: str = Form(...),
    next: str = Form("/account"),
    db: Session = Depends(get_db),
):
    next = _safe_next(next)
    if db.query(User).filter(User.email == email).first():
        return templates.TemplateResponse(
            request,
            "register.html",
            {"error": "Email уже зарегистрирован", "next": next},
            status_code=400,
        )
    user = User(email=email, password_hash=hash_password(password))
    db.add(user)
    db.commit()
    request.session["user_id"] = user.id
    return RedirectResponse(next, status_code=303)


@router.post("/logout")
def logout(request: Request):
    request.session.clear()
    return RedirectResponse("/login", status_code=303)
