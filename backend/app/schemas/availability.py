from __future__ import annotations

from pydantic import BaseModel

from app.schemas.reservation import PriceBreakdown
from app.schemas.room import RoomRead


class AvailabilityRoom(BaseModel):
    room: RoomRead
    price: PriceBreakdown
