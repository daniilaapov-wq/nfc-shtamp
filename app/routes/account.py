from urllib.parse import quote

from fastapi import APIRouter, Depends, Request
from fastapi.responses import RedirectResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User

router = APIRouter()
templates = Jinja2Templates(directory="app/templates")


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

    return templates.TemplateResponse(
        request,
        "account.html",
        {
            "user": user,
            "redeem": request.query_params.get("redeem"),
            "amount": request.query_params.get("amount"),
            "credited_to": request.query_params.get("credited_to"),
        },
    )