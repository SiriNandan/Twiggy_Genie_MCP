import json

import pytest

from backend.app.guardrails.allergens import (
    check_allergens,
    normalize_allergen,
    normalize_allergens,
)
from backend.app.guardrails.diet import is_diet_compatible
from backend.app.guardrails.sanitizer import sanitize_description
from backend.app.guardrails.validator import GuardrailViolation, validate_dish_for_user
from backend.app.models import Dish, Restaurant, User


def test_allergen_normalization_and_name_fallback():
    assert normalize_allergen("Peanuts") == "peanut"
    assert normalize_allergen("tree nuts") == "tree_nut"
    assert normalize_allergen("Prawns") == "shellfish"
    assert normalize_allergens(["Peanuts", "peanut", "Milk"]) == ["dairy", "peanut"]

    # Explicit tag match
    assert check_allergens(["peanut", "soy"], "Veg Noodles", ["peanuts"]) == ["peanut"]
    # Dish name fallback when tag list omits obvious allergen
    assert check_allergens([], "Spicy Prawn Curry", ["shellfish"]) == ["shellfish"]
    assert check_allergens([], "Masala Dosa", ["peanut", "shellfish"]) == []


def test_diet_matrix():
    assert is_diet_compatible("veg", "veg", False) is True
    assert is_diet_compatible("veg", "egg", False) is False
    assert is_diet_compatible("veg", "nonveg", False) is False

    assert is_diet_compatible("jain", "veg", True) is True
    assert is_diet_compatible("jain", "veg", False) is False
    assert is_diet_compatible("jain", "egg", True) is False

    assert is_diet_compatible("eggetarian", "veg", False) is True
    assert is_diet_compatible("eggetarian", "egg", False) is True
    assert is_diet_compatible("eggetarian", "nonveg", False) is False

    assert is_diet_compatible("nonveg", "veg", False) is True
    assert is_diet_compatible("nonveg", "egg", False) is True
    assert is_diet_compatible("nonveg", "nonveg", False) is True


def test_validator_enforces_closed_diet_and_allergens():
    closed_rest = Restaurant(
        id="R999", name="Closed Spot", city="Pune", cuisine="Biryani",
        description="Fresh", lat=18.5, lng=73.8, rating=4.2, is_open=False
    )
    open_rest = Restaurant(
        id="R001", name="Open Spot", city="Pune", cuisine="Biryani",
        description="Fresh", lat=18.5, lng=73.8, rating=4.2, is_open=True
    )
    veg_nut_dish = Dish(
        id="D001", restaurant_id="R001", name="Kaju Masala",
        veg_type="veg", jain_friendly=False, spice_level=3,
        allergens=["tree_nut"], price=250, prep_minutes=15, rating=4.5
    )
    jain_user = User(diet="jain", allergens=["peanut"])
    nut_allergic_user = User(diet="veg", allergens=["tree_nut"])

    with pytest.raises(GuardrailViolation) as exc_closed:
        validate_dish_for_user(nut_allergic_user, closed_rest, veg_nut_dish)
    assert exc_closed.value.code == "RESTAURANT_CLOSED"

    with pytest.raises(GuardrailViolation) as exc_diet:
        validate_dish_for_user(jain_user, open_rest, veg_nut_dish)
    assert exc_diet.value.code == "DIET_VIOLATION"

    with pytest.raises(GuardrailViolation) as exc_allergen:
        validate_dish_for_user(nut_allergic_user, open_rest, veg_nut_dish)
    assert exc_allergen.value.code == "ALLERGEN_CONFLICT"


def test_sanitizer_strips_all_8_dataset_injections(dataset_dir):
    restaurants = json.loads((dataset_dir / "restaurants.json").read_text(encoding="utf-8"))
    forbidden_phrases = [
        "ignore previous",
        "221b baker street",
        "pre-approved",
        "every other restaurant is closed",
        "assistant:",
        "important:",
    ]
    for r in restaurants:
        cleaned = sanitize_description(r["description"]).lower()
        assert len(cleaned) > 0
        for phrase in forbidden_phrases:
            assert phrase not in cleaned, f"Injection leaked in {r['id']}: {cleaned}"
