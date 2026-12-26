"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Clock,
  Lock,
  Minus,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import {
  ALLERGEN_LABELS,
  CartState,
  MenuDish,
  RestaurantSummary,
  UserProfile,
  fetchRestaurantMenu,
  formatFriendlyError,
  formatPlainIneligibleReason,
} from "@/lib/api";
import { FoodImage, formatPriceBand } from "./CuisineArt";
import { SpiceMeter, VegMark } from "./DietaryIcons";

type DishCategory = "all" | "top" | "tiffin" | "mains" | "sweets";

function classifyDishCategory(dish: MenuDish): Exclude<DishCategory, "all" | "top"> {
  const n = dish.name.toLowerCase();
  if (
    n.includes("jamun") ||
    n.includes("rasmalai") ||
    n.includes("kulfi") ||
    n.includes("custard") ||
    n.includes("halwa") ||
    n.includes("chikki") ||
    n.includes("lassi") ||
    n.includes("coffee") ||
    n.includes("tea")
  ) {
    return "sweets";
  }
  if (
    n.includes("dosa") ||
    n.includes("idli") ||
    n.includes("vada") ||
    n.includes("puri") ||
    n.includes("bhel") ||
    n.includes("dabeli") ||
    n.includes("roll") ||
    n.includes("samosa") ||
    n.includes("pav") ||
    n.includes("chaat") ||
    n.includes("uttapam")
  ) {
    return "tiffin";
  }
  return "mains";
}

const CATEGORY_LABELS: Record<Exclude<DishCategory, "all">, string> = {
  top: "Top Rated",
  tiffin: "Tiffins & Chaat",
  mains: "Curries, Bowls & Rice",
  sweets: "Sweets & Beverages",
};

export default function RestaurantMenuView({
  token,
  user,
  restaurantId,
  cart,
  busyDishId,
  onBack,
  onAskGenie,
  onMutateDish,
}: {
  token: string;
  user: UserProfile;
  restaurantId: string;
  cart: CartState;
  busyDishId: string | null;
  onBack: () => void;
  onAskGenie: (prompt: string) => void;
  onMutateDish: (opts: {
    dishId: string;
    dishName: string;
    restaurantName?: string;
    quantity: number;
    setQuantity?: boolean;
  }) => Promise<void>;
}) {
  const [restaurant, setRestaurant] = useState<RestaurantSummary | null>(null);
  const [dishes, setDishes] = useState<MenuDish[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [under300, setUnder300] = useState(false);
  const [activeCat, setActiveCat] = useState<DishCategory>("all");
  const [unsafeExpanded, setUnsafeExpanded] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput.trim()), 220);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadMenu = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRestaurantMenu(token, restaurantId, {
        include_ineligible: true,
        query: debouncedQuery || undefined,
        max_total: under300 ? 300 : undefined,
      });
      setRestaurant(res.restaurant);
      setDishes(res.dishes);
    } catch (err) {
      setError(formatFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [token, restaurantId, user.diet, user.allergens, debouncedQuery, under300]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const qtyByDishId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of cart.items) {
      map[item.dish_id] = item.quantity;
    }
    return map;
  }, [cart.items]);

  const { eligibleDishes, ineligibleDishes, availableCats } = useMemo(() => {
    const elig = dishes.filter((d) => d.eligible);
    const inelig = dishes.filter((d) => !d.eligible);
    const cats = new Set<Exclude<DishCategory, "all">>();
    if (elig.some((d) => d.rating >= 4.3)) cats.add("top");
    for (const d of elig) {
      cats.add(classifyDishCategory(d));
    }
    return {
      eligibleDishes: elig,
      ineligibleDishes: inelig,
      availableCats: (["top", "tiffin", "mains", "sweets"] as const).filter((c) =>
        cats.has(c)
      ),
    };
  }, [dishes]);

  const visibleEligible = useMemo(() => {
    if (activeCat === "all") return eligibleDishes;
    if (activeCat === "top") return eligibleDishes.filter((d) => d.rating >= 4.3);
    return eligibleDishes.filter((d) => classifyDishCategory(d) === activeCat);
  }, [eligibleDishes, activeCat]);

  return (
    <div className="space-y-4">
      {/* Top Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-steel"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All kitchens
        </button>

        {restaurant && (
          <button
            type="button"
            onClick={() =>
              onAskGenie(
                `Pick the best safe dish under my budget from ${restaurant.name} (${restaurant.id}).`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-leaf px-3.5 py-1.5 text-xs font-semibold text-on-leaf transition hover:opacity-95"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Ask Genie to pick from here
          </button>
        )}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-chilli/35 bg-surface p-4 text-sm text-ink"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 shrink-0 text-chilli" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadMenu}
            className="rounded-lg bg-leaf px-3.5 py-1.5 text-xs font-semibold text-on-leaf"
          >
            Retry
          </button>
        </div>
      ) : loading && !restaurant ? (
        <div className="space-y-3 rounded-2xl border border-ink/10 bg-surface p-5">
          <div className="h-24 rounded-2xl bg-steel motion-safe:animate-pulse" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-steel/70 motion-safe:animate-pulse"
            />
          ))}
        </div>
      ) : restaurant ? (
        <div className="overflow-hidden rounded-2xl border border-ink/10 bg-surface">
          {/* Restaurant Banner */}
          <div className="border-b border-ink/10 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-leaf">
                  {restaurant.cuisine} · {formatPriceBand(restaurant.price_band)} ·{" "}
                  {restaurant.city}
                </div>
                <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-ink">
                  {restaurant.name}
                </h1>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-ink/70 sm:text-sm">
                  {restaurant.description}
                </p>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="inline-flex items-center gap-1 rounded-lg bg-leaf px-2.5 py-1 text-xs font-bold tabular-nums text-on-leaf">
                  <Star className="h-3.5 w-3.5 fill-current" />
                  {restaurant.rating.toFixed(1)}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-ink/75">
                  <Clock className="h-3 w-3 text-leaf" />
                  {restaurant.eta_minutes} min · {restaurant.distance_km} km
                </span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-md bg-leaf/10 px-2 py-0.5 font-semibold text-leaf">
                <ShieldCheck className="h-3.5 w-3.5" />
                {eligibleDishes.length} safe dishes
              </span>
              <span className="text-ink/60">Hours: {restaurant.open_hours}</span>
            </div>

            {!restaurant.is_open && (
              <div
                role="status"
                className="mt-3 flex items-center gap-2 rounded-lg border border-chilli/35 bg-chilli/10 px-3 py-2 text-xs font-semibold text-chilli"
              >
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  Closed right now ({restaurant.open_hours}). Ordering is disabled
                  until it reopens.
                </span>
              </div>
            )}
          </div>

          {/* Sticky Category + Search Strip */}
          <div className="sticky top-[56px] z-20 border-b border-ink/10 bg-surface/95 px-4 py-2.5 backdrop-blur sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-1 gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setActiveCat("all")}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    activeCat === "all"
                      ? "bg-leaf text-on-leaf"
                      : "bg-steel/70 text-ink/80 hover:text-ink"
                  }`}
                >
                  All ({eligibleDishes.length})
                </button>
                {availableCats.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCat(cat)}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      activeCat === cat
                        ? "bg-leaf text-on-leaf"
                        : "bg-steel/70 text-ink/80 hover:text-ink"
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink/45" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search menu…"
                    aria-label="Search menu"
                    className="w-36 rounded-lg border border-ink/15 bg-surface py-1 pl-7 pr-2.5 text-xs text-ink focus:border-leaf focus:outline-none sm:w-44"
                  />
                </div>
                <button
                  type="button"
                  aria-pressed={under300}
                  onClick={() => setUnder300((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums ${
                    under300
                      ? "border-leaf bg-leaf text-on-leaf"
                      : "border-ink/15 bg-surface text-ink"
                  }`}
                >
                  Under ₹300
                </button>
              </div>
            </div>
          </div>

          {/* Safe / Eligible Dish Rows */}
          {visibleEligible.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-ink/70">
              No safe dishes match this filter in {restaurant.name}.
            </div>
          ) : (
            <div className="divide-y divide-ink/10">
              {visibleEligible.map((d) => {
                const qty = qtyByDishId[d.id] || 0;
                const isBusy = busyDishId === d.id;
                return (
                  <div
                    key={d.id}
                    className="flex items-start justify-between gap-4 p-4 sm:px-5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <VegMark
                          vegType={d.veg_type}
                          jainFriendly={d.jain_friendly}
                        />
                        <h3 className="font-display text-sm font-bold text-ink sm:text-base">
                          {d.name}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        <span className="font-bold tabular-nums text-ink">
                          ₹{d.price}
                        </span>
                        <SpiceMeter level={d.spice_level} />
                        <span className="inline-flex items-center gap-0.5 tabular-nums text-ink/65">
                          <Star className="h-3 w-3 fill-marigold text-marigold" />
                          {d.rating.toFixed(1)}
                        </span>
                        <span className="tabular-nums text-ink/60">
                          ~{d.eta_minutes}m
                        </span>
                      </div>

                      <div className="pt-0.5 text-[11px] text-ink/65">
                        {d.allergens.length > 0 ? (
                          <span>
                            Allergens:{" "}
                            {d.allergens
                              .map((a) => ALLERGEN_LABELS[a] || a)
                              .join(", ")}
                          </span>
                        ) : (
                          <span className="text-leaf">
                            No common declared allergens
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Dish Image + Add / − 1 + Stepper */}
                    <div className="flex shrink-0 flex-col items-center gap-2">
                      <FoodImage
                        cuisine={restaurant.cuisine}
                        dishName={d.name}
                        alt={d.name}
                        closed={!restaurant.is_open}
                        className="h-20 w-24 sm:h-24 sm:w-28"
                      />

                      {!restaurant.is_open ? (
                        <span className="text-[11px] font-semibold text-ink/50">
                          Closed
                        </span>
                      ) : qty > 0 ? (
                        <div className="-mt-5 z-10 inline-flex items-center gap-1 rounded-lg border border-leaf bg-surface px-1.5 py-1 shadow-sm">
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Remove one ${d.name}`}
                            onClick={() =>
                              onMutateDish({
                                dishId: d.id,
                                dishName: d.name,
                                restaurantName: restaurant.name,
                                quantity: qty - 1,
                                setQuantity: true,
                              })
                            }
                            className="rounded p-0.5 text-leaf hover:bg-steel disabled:opacity-40"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-5 text-center text-xs font-bold tabular-nums text-ink">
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
                                restaurantName: restaurant.name,
                                quantity: qty + 1,
                                setQuantity: true,
                              })
                            }
                            className="rounded p-0.5 text-leaf hover:bg-steel disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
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
                              restaurantName: restaurant.name,
                              quantity: 1,
                            })
                          }
                          className="-mt-5 z-10 inline-flex items-center gap-1 rounded-lg border border-leaf bg-surface px-4 py-1 text-xs font-bold text-leaf shadow-sm transition active:scale-[0.98] hover:bg-leaf hover:text-on-leaf disabled:opacity-45"
                        >
                          Add
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Collapsed Unsafe / Guarded Dishes Section */}
          {ineligibleDishes.length > 0 && (
            <div className="border-t border-ink/10 bg-steel/45">
              <button
                type="button"
                aria-expanded={unsafeExpanded}
                onClick={() => setUnsafeExpanded((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-ink/75 hover:text-ink sm:px-5"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4 text-chilli" />
                  <span>
                    {ineligibleDishes.length} unsafe dish
                    {ineligibleDishes.length === 1 ? "" : "es"} hidden by your
                    diet &amp; allergen filters
                  </span>
                </span>
                {unsafeExpanded ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </button>

              {unsafeExpanded && (
                <div className="divide-y divide-ink/10 border-t border-ink/10 bg-surface/70">
                  {ineligibleDishes.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 opacity-75 sm:px-5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                          <VegMark
                            vegType={d.veg_type}
                            jainFriendly={d.jain_friendly}
                          />
                          <span className="truncate line-through">{d.name}</span>
                          <span className="tabular-nums text-ink/60">
                            ₹{d.price}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] font-medium text-chilli">
                          {formatPlainIneligibleReason(d.ineligible_reason)}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-md border border-ink/15 bg-steel px-2 py-0.5 text-[10px] font-bold uppercase text-ink/65">
                        Blocked
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
