import pytest

from backend.app.models import Dish, Restaurant
from backend.seed.seed_db import seed_database


@pytest.mark.asyncio
async def test_seed_preserves_ids_and_is_idempotent(async_session, dataset_dir):
    counts1 = await seed_database(async_session, dataset_dir)
    assert counts1 == {"restaurants": 120, "dishes": 3000}

    r1 = await async_session.get(Restaurant, "R001")
    r120 = await async_session.get(Restaurant, "R120")
    d1 = await async_session.get(Dish, "D0001")
    d3000 = await async_session.get(Dish, "D3000")

    assert r1 is not None and r1.city == "Bengaluru"
    assert r120 is not None
    assert d1 is not None and d1.restaurant_id == "R001"
    assert d3000 is not None

    counts2 = await seed_database(async_session, dataset_dir)
    assert counts2 == {"restaurants": 120, "dishes": 3000}
