from pydantic import BaseModel, Field


class AddCartItemRequest(BaseModel):
    dish_id: str
    quantity: int = Field(default=1, ge=0, le=50)
    replace_cart: bool = False
    set_quantity: bool = False
