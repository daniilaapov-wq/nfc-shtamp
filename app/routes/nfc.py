from fastapi import APIRouter, Request
from fastapi.responses import RedirectResponse
from fastapi.templating import Jinja2Templates

router = APIRouter()
templates = Jinja2Templates(directory="app/templates")


@router.get("/admin/nfc")
def nfc_page(request: Request):
    if not request.session.get("is_admin"):
        return RedirectResponse("/admin/login", status_code=303)
    token = request.query_params.get("token", "")
    return templates.TemplateResponse(
        request, "nfc.html", {"token": token}
    )