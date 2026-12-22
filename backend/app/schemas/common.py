from __future__ import annotations

from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, PlainSerializer

# Money is computed with Decimal on the server and sent to the browser as a JSON
# number for straightforward display. Database columns stay exact Numeric values.
Money = Annotated[
    Decimal, PlainSerializer(lambda value: float(value), return_type=float, when_used="json")
]


class MessageResponse(BaseModel):
    message: str
