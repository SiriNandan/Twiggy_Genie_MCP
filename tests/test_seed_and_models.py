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


def test_normalize_db_url_strips_supabase_pgbouncer_query_params():
    from backend.app.db import normalize_db_url

    raw = '"postgresql://postgres.abc:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require"'
    norm = normalize_db_url(raw)
    assert norm == "postgresql+asyncpg://postgres.abc:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres"
    assert normalize_db_url("postgres://u:p@host:5432/db") == "postgresql+asyncpg://u:p@host:5432/db"
    # Raw '@' inside password must be percent-encoded automatically via rsplit('@', 1)
    assert (
        normalize_db_url("postgresql://postgres.ref:Pass@12345@aws-0-eu-west-1.pooler.supabase.com:6543/postgres")
        == "postgresql+asyncpg://postgres.ref:Pass%4012345@aws-0-eu-west-1.pooler.supabase.com:6543/postgres"
    )


@pytest.mark.asyncio
async def test_postgres_engine_disables_both_asyncpg_and_sqlalchemy_prepared_statement_caches(monkeypatch):
    import backend.app.db as db_mod
    from backend.app.guardrails.diet import is_diet_compatible, normalize_diet

    captured: dict = {}
    real_create = db_mod.create_async_engine

    def spy_create(url: str, **kwargs):
        captured["url"] = url
        captured["kwargs"] = kwargs
        return real_create(url, **kwargs)

    monkeypatch.setattr(db_mod, "create_async_engine", spy_create)
    eng = db_mod.build_engine(
        "postgresql://postgres.ref:secret@aws-0-us-east-2.pooler.supabase.com:6543/postgres"
    )
    try:
        cargs = captured["kwargs"]["connect_args"]
        assert cargs["statement_cache_size"] == 0
        assert cargs["prepared_statement_cache_size"] == 0
        assert callable(cargs["prepared_statement_name_func"])

        assert normalize_diet("all") == "nonveg"
        assert is_diet_compatible("all", "veg", False) is True
        assert is_diet_compatible("all", "egg", False) is True
        assert is_diet_compatible("all", "nonveg", False) is True
    finally:
        await eng.dispose()



