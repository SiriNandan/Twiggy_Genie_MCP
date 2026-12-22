from pydantic import BaseModel


class PlaceOrderRequest(BaseModel):
    confirmation_id: str
    high_value_confirmed: bool = False
