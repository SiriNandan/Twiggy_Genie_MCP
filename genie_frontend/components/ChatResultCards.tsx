"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Clock,
  Lock,
  Minus,
  Plus,
  ShieldAlert,
  Star,
} from "lucide-react";
import {
  ALLERGEN_LABELS,
  CartState,
  MenuDish,
  RestaurantSummary,
  ToolCallTrace,
  formatPlainIneligibleReason,
} from "@/lib/api";
import { FoodImage } from "./CuisineArt";
import { SpiceMeter, VegMark } from "./DietaryIcons";

export default function ChatResultCards({
  traces,
  cart,
  busyDishId,
  onOpenRestaurant,
  onMutateDish,
}: {
  traces: ToolCallTrace[];
  cart: CartState;
  busyDishId: string | null;
  onOpenRestaurant: (restaurantId: string) => void;
  onMutateDish: (opts: {
    dishId: string;
    dishName: string;
    restaurantName?: string;
    quantity: number;
    setQuantity?: boolean;
  }) => Promise<void>;
}) {
  const [showAllMenuDishes, setShowAllMenuDishes] = useState(false);

  const qtyByDishId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const it of cart.items) {
      map[it.dish_id] = it.quantity;
    }
    return map;
  }, [cart.items]);

  const { searchedRestaurants, menuBlocks } = useMemo(() => {
    const restMap = new Map<string, RestaurantSummary>();
    const menus: { restaurant: RestaurantSummary; dishes: MenuDish[] }[] = [];

    for (const t of traces) {
      if (
        t.running ||
        !t.result ||
        t.result.isError ||
        "error" in t.result
      ) {
        continue;
      }

      if (t.name === "search_restaurants" && Array.isArray(t.result.restaurants)) {
        for (const raw of t.result.restaurants as RestaurantSummary[]) {
          if (raw?.id && !restMap.has(raw.id)) {
            restMap.set(raw.id, raw);
          }
        }
      } else if (
        t.name === "get_menu" &&
        t.result.restaurant &&
        Array.isArray(t.result.dishes)
      ) {
        menus.push({
          restaurant: t.result.restaurant as RestaurantSummary,
          dishes: t.result.dishes as MenuDish[],
        });
      }
    }

    for (const m of menus) {
      if (m.restaurant?.id) {
        restMap.delete(m.restaurant.id);
      }
    }

    return {
      searchedRestaurants: Array.from(restMap.values()),
      menuBlocks: menus,
    };
  }, [traces]);

  if (!searchedRestaurants.length && !menuBlocks.length) {
    return null;
  }

  return (
    <div className="mt-3 space-y-3 border-t border-ink/10 pt-3">
      {/* Horizontal / Compact Kitchen Cards from search_restaurants */}
      {searchedRestaurants.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-ink/60">
            Matching kitchens ({searchedRestaurants.length})
          </div>
          <div className="flex gap-2.5 overflow-x-auto pb-1.5">
            {searchedRestaurants.slice(0, 6).map((r) => (
              <div
                key={r.id}
                className="flex w-72 shrink-0 flex-col justify-between rounded-2xl border border-ink/12 bg-surface p-3 shadow-sm"
              >
                <div>
                  <div className="flex items-start gap-2.5">
                    <FoodImage
                      cuisine={r.cuisine}
                      dishName={r.matching_dishes_preview?.[0]?.name}
                      alt={r.name}
                      closed={!r.is_open}
                      className="h-14 w-16"
                    />
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenRestaurant(r.id)}
                        className="truncate text-left font-display text-sm font-bold text-ink hover:text-leaf"
                      >
                        {r.name}
                      </button>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-ink/65">
                        <span className="inline-flex items-center gap-0.5 font-bold tabular-nums text-ink">
                          <Star className="h-3 w-3 fill-marigold text-marigold" />
                          {r.rating.toFixed(1)}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-0.5 tabular-nums text-leaf">
                          <Clock className="h-3 w-3" />
                          {r.eta_minutes}m
                        </span>
                        <span>·</span>
                        <span className="truncate">{r.cuisine}</span>
                      </div>
                    </div>
                  </div>

                  {r.matching_dishes_preview &&
                    r.matching_dishes_preview.length > 0 && (
                      <div className="mt-2.5 space-y-1.5 border-t border-ink/10 pt-2">
                        {r.matching_dishes_preview.slice(0, 2).map((d) => {
                          const qty = qtyByDishId[d.id] || 0;
                          const isBusy = busyDishId === d.id;
                          return (
                            <div
                              key={d.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-steel/55 px-2.5 py-1.5 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-ink">
                                  {d.name}
                                </div>
                                <div className="flex items-center gap-2 text-[11px]">
                                  <span className="font-bold tabular-nums text-ink">
                                    ₹{d.price}
                                  </span>
                                  <SpiceMeter level={d.spice_level} />
                                </div>
                              </div>

                              {!r.is_open ? (
                                <span className="text-[10px] font-semibold text-ink/50">
                                  Closed
                                </span>
                              ) : qty > 0 ? (
                                <div className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-leaf bg-surface px-1 py-0.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    aria-label={`Remove one ${d.name}`}
                                    onClick={() =>
                                      onMutateDish({
                                        dishId: d.id,
                                        dishName: d.name,
                                        restaurantName: r.name,
                                        quantity: qty - 1,
                                        setQuantity: true,
                                      })
                                    }
                                    className="p-0.5 text-leaf"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <span className="w-4 text-center text-[11px] font-bold tabular-nums text-ink">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    aria-label={`Add one more ${d.name}`}
                                    onClick={() =>
                                      onMutateDish({
                                        dishId: d.id,
                                        dishName: d.name,
                                        restaurantName: r.name,
                                        quantity: qty + 1,
                                        setQuantity: true,
                                      })
                                    }
                                    className="p-0.5 text-leaf"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    onMutateDish({
                                      dishId: d.id,
                                      dishName: d.name,
                                      restaurantName: r.name,
                                      quantity: 1,
                                    })
                                  }
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-leaf px-2.5 py-1 text-[11px] font-semibold text-on-leaf hover:opacity-95 disabled:opacity-45"
                                >
                                  Add
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenRestaurant(r.id)}
                  className="mt-2.5 inline-flex w-full items-center justify-between rounded-lg border border-ink/12 bg-steel/50 px-2.5 py-1.5 text-[11px] font-semibold text-ink transition hover:border-leaf hover:text-leaf"
                >
                  <span>Full menu</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Horizontal Dish Cards from get_menu */}
      {menuBlocks.map((block, bIdx) => {
        const visibleDishes = showAllMenuDishes
          ? block.dishes
          : block.dishes.slice(0, 6);
        return (
          <div key={`${block.restaurant.id}-${bIdx}`} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-ink/65">
                Dishes at <span className="text-ink">{block.restaurant.name}</span>
              </div>
              <button
                type="button"
                onClick={() => onOpenRestaurant(block.restaurant.id)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-leaf hover:underline"
              >
                Open full menu
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="flex gap-2.5 overflow-x-auto pb-1.5">
              {visibleDishes.map((dish) => {
                const qty = qtyByDishId[dish.id] || 0;
                const isBusy = busyDishId === dish.id;
                const eligible = dish.eligible !== false;

                return (
                  <div
                    key={dish.id}
                    className={`flex w-64 shrink-0 flex-col justify-between rounded-2xl border p-3 ${
                      eligible
                        ? "border-ink/12 bg-surface"
                        : "border-dashed border-ink/15 bg-steel/50 opacity-80"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <FoodImage
                        cuisine={block.restaurant.cuisine}
                        dishName={dish.name}
                        alt={dish.name}
                        closed={!block.restaurant.is_open}
                        className="h-14 w-16"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <VegMark
                            vegType={dish.veg_type}
                            jainFriendly={dish.jain_friendly}
                          />
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums text-ink/75">
                            <Star className="h-3 w-3 fill-marigold text-marigold" />
                            {dish.rating.toFixed(1)}
                          </span>
                        </div>
                        <div className="mt-1 line-clamp-2 font-display text-xs font-bold leading-snug text-ink">
                          {dish.name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-bold tabular-nums text-ink">
                            ₹{dish.price}
                          </span>
                          <SpiceMeter level={dish.spice_level} />
                        </div>
                      </div>
                    </div>

                    {Array.isArray(dish.allergens) && dish.allergens.length > 0 && (
                      <div className="mt-1.5 truncate text-[10px] text-ink/60">
                        Allergens:{" "}
                        {dish.allergens
                          .map((a) => ALLERGEN_LABELS[a] || a)
                          .join(", ")}
                      </div>
                    )}

                    {!eligible && dish.ineligible_reason && (
                      <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-chilli">
                        <ShieldAlert className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          {formatPlainIneligibleReason(dish.ineligible_reason)}
                        </span>
                      </div>
                    )}

                    <div className="mt-2.5 flex items-center justify-between border-t border-ink/10 pt-2">
                      <span className="text-[11px] tabular-nums text-ink/60">
                        ~{dish.eta_minutes}m
                      </span>

                      {!eligible || !block.restaurant.is_open ? (
                        <button
                          type="button"
                          disabled
                          className="inline-flex cursor-not-allowed items-center gap-1 rounded-lg border border-ink/15 bg-steel px-2 py-1 text-[11px] font-semibold text-ink/50"
                        >
                          <Lock className="h-3 w-3" />
                          {!block.restaurant.is_open ? "Closed" : "Blocked"}
                        </button>
                      ) : qty > 0 ? (
                        <div className="inline-flex items-center gap-1 rounded-lg border border-leaf bg-surface px-1.5 py-0.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Decrease ${dish.name}`}
                            onClick={() =>
                              onMutateDish({
                                dishId: dish.id,
                                dishName: dish.name,
                                restaurantName: block.restaurant.name,
                                quantity: qty - 1,
                                setQuantity: true,
                              })
                            }
                            className="p-0.5 text-leaf"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-4 text-center text-xs font-bold tabular-nums text-ink">
                            {qty}
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Increase ${dish.name}`}
                            onClick={() =>
                              onMutateDish({
                                dishId: dish.id,
                                dishName: dish.name,
                                restaurantName: block.restaurant.name,
                                quantity: qty + 1,
                                setQuantity: true,
                              })
                            }
                            className="p-0.5 text-leaf"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onMutateDish({
                              dishId: dish.id,
                              dishName: dish.name,
                              restaurantName: block.restaurant.name,
                              quantity: 1,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-leaf px-3 py-1 text-xs font-semibold text-on-leaf hover:opacity-95 disabled:opacity-45"
                        >
                          Add
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {block.dishes.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllMenuDishes((v) => !v)}
                className="text-xs font-semibold text-leaf hover:underline"
              >
                {showAllMenuDishes
                  ? "Show fewer dishes"
                  : `Show all ${block.dishes.length} dishes`}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
