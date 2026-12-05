from fastapi import APIRouter, Depends, Request
from fastapi.responses import RedirectResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..rewards import PAID_DRINKS_PER_GIFT, get_rewards

router = APIRouter()
templates = Jinja2Templates(directory="app/templates")


@router.get("/nfc")
def scan_menu(request: Request, db: Session = Depends(get_db)):
    user_id = request.session.get("user_id")
    user = db.get(User, user_id) if user_id else None
    return templates.TemplateResponse(
        request, "nfc_scan.html",
        {"rewards": get_rewards(db, user) if user else None, "paid_per_gift": PAID_DRINKS_PER_GIFT},
    )


@router.get("/nfc-demo")
def nfc_demo(request: Request):
    return templates.TemplateResponse(request, "nfc_demo.html")


@router.get("/admin/nfc")
def nfc_page(request: Request):
    if not request.session.get("is_admin"):
        return RedirectResponse("/admin/login", status_code=303)
    token = request.query_params.get("token", "")
    return templates.TemplateResponse(
        request, "nfc.html", {"token": token}
    )
