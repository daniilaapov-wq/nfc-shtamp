import os
from fastapi import FastAPI, Request
from fastapi.responses import RedirectResponse
from starlette.middleware.sessions import SessionMiddleware

from .database import Base, engine
from .routes import account, admin, auth, nfc, redeem, venues

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Кофейная карта")

SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-change-me-in-prod")
app.add_middleware(SessionMiddleware, secret_key=SECRET_KEY)

app.include_router(auth.router)
app.include_router(account.router)
app.include_router(admin.router)
app.include_router(redeem.router)
app.include_router(nfc.router)
app.include_router(venues.router)


@app.get("/")
def index(request: Request):
    if request.session.get("user_id"):
        return RedirectResponse("/account", status_code=303)
    if request.session.get("is_admin"):
        return RedirectResponse("/admin", status_code=303)
    return RedirectResponse("/login", status_code=303)
