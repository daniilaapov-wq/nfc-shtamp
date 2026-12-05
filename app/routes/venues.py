from fastapi import APIRouter, Depends, Request
from fastapi.templating import Jinja2Templates
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Venue

router = APIRouter()
templates = Jinja2Templates(directory="app/templates")


@router.get("/map")
def venue_map(request: Request, db: Session = Depends(get_db)):
    venues = db.scalars(select(Venue).where(Venue.enabled).order_by(Venue.name, Venue.address))
    points = [
        {"id": venue.id, "name": venue.name, "address": venue.address,
         "latitude": venue.latitude, "longitude": venue.longitude}
        for venue in venues
    ]
    return templates.TemplateResponse(request, "venue_map.html", {"points": points})
