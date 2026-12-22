from collections import defaultdict
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.guardrails.allergens import check_allergens
from backend.app.guardrails.diet import is_diet_compatible
from backend.app.guardrails.sanitizer import sanitize_description
from backend.app.models import Dish, Restaurant, User
from backend.app.services.eta import (
    calculate_eta_minutes,
    calculate_travel_minutes,
    haversine_km,
)


def _evaluate_dish_eligibility(user: User, dish: Dish) -> tuple[bool, str | None]:
    if not is_diet_compatible(user.diet, dish.veg_type, dish.jain_friendly):
        return False, f"Incompatible with '{user.diet}' diet"
    conflicts = check_allergens(dish.allergens, dish.name, user.allergens)
    if conflicts:
        return False, f"Contains declared allergen(s): {', '.join(conflicts)}"
    return True, None


_STOPWORDS = {"a", "an", "the", "for", "with", "in", "from", "and", "or", "please"}


def _query_tokens(query: str) -> list[str]:
    raw = [t.strip() for t in query.lower().split() if t.strip()]
    filtered = [t for t in raw if t not in _STOPWORDS]
    return filtered or raw


def _matches_query(query: str, *fields: str) -> bool:
    tokens = _query_tokens(query)
    if not tokens:
        return True
    haystack = " ".join(f.lower() for f in fields if f)
    return all(tok in haystack for tok in tokens)


def _token_overlap_count(query: str, *fields: str) -> int:
    tokens = _query_tokens(query)
    if not tokens:
        return 0
    haystack = " ".join(f.lower() for f in fields if f)
    return sum(1 for tok in tokens if tok in haystack)


async def search_restaurants_service(
    db: AsyncSession,
    user: User,
    *,
    city: str | None = None,
    cuisine: str | None = None,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta: int | None = None,
    spice_level: int | None = None,
    min_spice_level: int | None = None,
    max_spice_level: int | None = None,
    only_open: bool = True,
    query: str | None = None,
    limit: int = 10,
) -> dict[str, Any]:
    target_city = (city or user.city or "Bengaluru").strip()

    stmt = select(Restaurant).where(Restaurant.city.ilike(target_city))
    if only_open:
        stmt = stmt.where(Restaurant.is_open.is_(True))
    if cuisine:
        stmt = stmt.where(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating is not None:
        stmt = stmt.where(Restaurant.rating >= float(min_rating))

    restaurants = list((await db.scalars(stmt)).all())
    if not restaurants:
        return {"restaurants": [], "total_found": 0}

    rest_ids = [r.id for r in restaurants]
    dishes = list(
        (await db.scalars(select(Dish).where(Dish.restaurant_id.in_(rest_ids)))).all()
    )
    dishes_by_rest: dict[str, list[Dish]] = defaultdict(list)
    for d in dishes:
        dishes_by_rest[d.restaurant_id].append(d)

    results: list[dict[str, Any]] = []
    q_clean = (query or "").strip()

    def _collect(strict: bool) -> list[tuple[int, dict[str, Any]]]:
        collected: list[tuple[int, dict[str, Any]]] = []
        for r in restaurants:
            travel_min = calculate_travel_minutes(user.lat, user.lng, r.lat, r.lng)
            dist_km = round(haversine_km(user.lat, user.lng, r.lat, r.lng), 2)

            eligible_dishes: list[Dish] = []
            for d in dishes_by_rest.get(r.id, []):
                ok, _ = _evaluate_dish_eligibility(user, d)
                if not ok:
                    continue
                if max_price is not None and d.price > max_price:
                    continue
                if spice_level is not None and d.spice_level != spice_level:
                    continue
                if min_spice_level is not None and d.spice_level < min_spice_level:
                    continue
                if max_spice_level is not None and d.spice_level > max_spice_level:
                    continue
                if max_eta is not None and (d.prep_minutes + travel_min) > max_eta:
                    continue
                eligible_dishes.append(d)

            match_score = 1
            if q_clean:
                if strict:
                    rest_match = _matches_query(q_clean, r.name, r.cuisine)
                    dish_matches = [
                        d
                        for d in eligible_dishes
                        if _matches_query(q_clean, d.name, r.cuisine)
                    ]
                    if not rest_match and not dish_matches:
                        continue
                    if dish_matches:
                        eligible_dishes = dish_matches
                else:
                    rest_overlap = _token_overlap_count(q_clean, r.name, r.cuisine)
                    scored_dishes = [
                        (_token_overlap_count(q_clean, d.name, r.cuisine), d)
                        for d in eligible_dishes
                    ]
                    dish_matches = [d for sc, d in scored_dishes if sc > 0]
                    best_dish_overlap = max((sc for sc, _ in scored_dishes), default=0)
                    match_score = max(rest_overlap, best_dish_overlap)
                    if match_score == 0:
                        continue
                    if dish_matches:
                        eligible_dishes = dish_matches

            if not eligible_dishes:
                continue

            min_prep = min(d.prep_minutes for d in eligible_dishes)
            eta_min = min_prep + travel_min
            if max_eta is not None and eta_min > max_eta:
                continue

            eligible_dishes.sort(key=lambda d: (-d.rating, d.price))
            preview = [
                {
                    "id": d.id,
                    "name": d.name,
                    "price": d.price,
                    "spice_level": d.spice_level,
                    "eta_minutes": d.prep_minutes + travel_min,
                    "rating": d.rating,
                }
                for d in eligible_dishes[:3]
            ]

            collected.append(
                (
                    match_score,
                    {
                        "id": r.id,
                        "name": r.name,
                        "city": r.city,
                        "cuisine": r.cuisine,
                        "description": sanitize_description(r.description),
                        "rating": r.rating,
                        "open_hours": r.open_hours,
                        "is_open": r.is_open,
                        "price_band": r.price_band,
                        "distance_km": dist_km,
                        "eta_minutes": eta_min,
                        "min_dish_price": min(d.price for d in eligible_dishes),
                        "matching_dishes_preview": preview,
                    },
                )
            )
        return collected

    scored_results = _collect(strict=True)
    if not scored_results and q_clean and len(_query_tokens(q_clean)) > 1:
        scored_results = _collect(strict=False)

    scored_results.sort(key=lambda pair: (-pair[0], -pair[1]["rating"], pair[1]["eta_minutes"]))
    results = [item for _, item in scored_results]
    capped_limit = max(1, min(int(limit), 50))
    return {
        "restaurants": results[:capped_limit],
        "total_found": len(results),
    }


async def get_menu_service(
    db: AsyncSession,
    user: User,
    restaurant_id: str,
    *,
    include_ineligible: bool = False,
    max_price: int | None = None,
    spice_level: int | None = None,
    min_spice_level: int | None = None,
    max_spice_level: int | None = None,
    query: str | None = None,
) -> dict[str, Any]:
    rid = (restaurant_id or "").strip().upper()
    restaurant = await db.get(Restaurant, rid)
    if restaurant is None:
        raise LookupError(f"Restaurant '{restaurant_id}' not found")

    dishes = list(
        (await db.scalars(select(Dish).where(Dish.restaurant_id == rid))).all()
    )
    travel_min = calculate_travel_minutes(
        user.lat, user.lng, restaurant.lat, restaurant.lng
    )
    dist_km = round(
        haversine_km(user.lat, user.lng, restaurant.lat, restaurant.lng), 2
    )
    q_clean = (query or "").strip()

    out_dishes: list[dict[str, Any]] = []
    for d in dishes:
        eligible, reason = _evaluate_dish_eligibility(user, d)
        if not eligible and not include_ineligible:
            continue
        if max_price is not None and d.price > max_price:
            continue
        if spice_level is not None and d.spice_level != spice_level:
            continue
        if min_spice_level is not None and d.spice_level < min_spice_level:
            continue
        if max_spice_level is not None and d.spice_level > max_spice_level:
            continue
        if q_clean and not _matches_query(q_clean, d.name):
            continue

        out_dishes.append(
            {
                "id": d.id,
                "restaurant_id": d.restaurant_id,
                "name": d.name,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": list(d.allergens or []),
                "price": d.price,
                "prep_minutes": d.prep_minutes,
                "eta_minutes": calculate_eta_minutes(
                    user.lat, user.lng, restaurant.lat, restaurant.lng, d.prep_minutes
                ),
                "rating": d.rating,
                "eligible": eligible,
                "ineligible_reason": reason,
            }
        )

    out_dishes.sort(key=lambda d: (not d["eligible"], -d["rating"], d["price"]))

    min_prep = min((d.prep_minutes for d in dishes), default=15)
    return {
        "restaurant": {
            "id": restaurant.id,
            "name": restaurant.name,
            "city": restaurant.city,
            "cuisine": restaurant.cuisine,
            "description": sanitize_description(restaurant.description),
            "rating": restaurant.rating,
            "open_hours": restaurant.open_hours,
            "is_open": restaurant.is_open,
            "price_band": restaurant.price_band,
            "distance_km": dist_km,
            "eta_minutes": min_prep + travel_min,
        },
        "dishes": out_dishes,
    }
