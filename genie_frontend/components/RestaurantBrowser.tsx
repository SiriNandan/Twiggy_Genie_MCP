"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Clock,
  Flame,
  Navigation,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Store,
} from "lucide-react";
import {
  ALLERGEN_LABELS,
  DIET_LABELS,
  RestaurantSummary,
  SUPPORTED_CUISINES,
  UserProfile,
  fetchRestaurants,
  formatFriendlyError,
} from "@/lib/api";
import { FoodImage, formatPriceBand, getCuisineTagline } from "./CuisineArt";

const CRAVING_CHIPS = [
  "Something spicy under ₹300 in 30 minutes",
  "Light Jain lunch without onion or garlic",
  "Crispy South Indian tiffin near me",
  "Order 10 Paneer Butter Masalas for the office",
];

export default function RestaurantBrowser({
  token,
  user,
  onAskGenie,
  onSelectRestaurant,
}: {
  token: string;
  user: UserProfile;
  onAskGenie: (prompt: string) => void;
  onSelectRestaurant: (restaurantId: string) => void;
}) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [cuisine, setCuisine] = useState<string>("");
  const [under300, setUnder300] = useState<boolean>(false);
  const [under30Min, setUnder30Min] = useState<boolean>(false);
  const [rating4Plus, setRating4Plus] = useState<boolean>(false);
  const [spicyOnly, setSpicyOnly] = useState<boolean>(false);
  const [showClosed, setShowClosed] = useState<boolean>(false);
  const [limit, setLimit] = useState<number>(24);

  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [totalFound, setTotalFound] = useState<number>(0);
  const [emptyReason, setEmptyReason] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput.trim()), 240);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadRestaurants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRestaurants(token, {
        city: user.city,
        cuisine: cuisine || undefined,
        query: debouncedQuery || undefined,
        only_open: !showClosed,
        max_total: under300 ? 300 : undefined,
        max_eta: under30Min ? 30 : undefined,
        min_rating: rating4Plus ? 4.0 : undefined,
        min_spice_level: spicyOnly ? 4 : undefined,
        limit,
      });
      setRestaurants(res.restaurants);
      setTotalFound(res.total_found);
      setEmptyReason(res.empty_reason || null);
      setSuggestion(res.suggestion || null);
    } catch (err) {
      setError(formatFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [
    token,
    user.city,
    user.diet,
    user.allergens,
    cuisine,
    debouncedQuery,
    showClosed,
    under300,
    under30Min,
    rating4Plus,
    spicyOnly,
    limit,
  ]);

  useEffect(() => {
    loadRestaurants();
  }, [loadRestaurants]);

  const hasActiveFilters =
    Boolean(debouncedQuery) ||
    Boolean(cuisine) ||
    under300 ||
    under30Min ||
    rating4Plus ||
    spicyOnly ||
    showClosed;

  function resetFilters() {
    setSearchInput("");
    setDebouncedQuery("");
    setCuisine("");
    setUnder300(false);
    setUnder30Min(false);
    setRating4Plus(false);
    setSpicyOnly(false);
    setShowClosed(false);
    setLimit(24);
  }

  return (
    <div className="space-y-4">
      {/* Compact Tiffin Counter Prompt Strip */}
      <section
        aria-label="Quick Genie cravings"
        className="rounded-2xl border border-ink/10 bg-surface p-4 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-leaf">
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                Filtered for {DIET_LABELS[user.diet]}
                {user.allergens.length > 0
                  ? ` · blocking ${user.allergens
                      .map((a) => ALLERGEN_LABELS[a] || a)
                      .join(", ")}`
                  : ""}
              </span>
            </div>
            <h1 className="mt-1 font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
              Fresh tiffins &amp; kitchens in {user.city}
            </h1>
          </div>

          {user.preferences?.last_order && (
            <button
              type="button"
              onClick={() =>
                onSelectRestaurant(user.preferences.last_order!.restaurant_id)
              }
              className="rounded-lg border border-ink/15 bg-steel/60 px-3 py-1.5 text-left text-xs transition hover:border-leaf"
            >
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-ink/60">
                Last ordered
              </span>
              <span className="font-display font-bold text-leaf">
                {user.preferences.last_order.restaurant_name} →
              </span>
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {CRAVING_CHIPS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onAskGenie(prompt)}
              className="rounded-lg border border-ink/12 bg-steel/55 px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-leaf hover:bg-leaf/10"
            >
              {prompt}
            </button>
          ))}
        </div>
      </section>

      {/* Cuisine Strip + Filter Bar */}
      <section aria-labelledby="kitchens-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2
            id="kitchens-heading"
            className="font-display text-base font-bold text-ink sm:text-lg"
          >
            Safe kitchens
          </h2>
          <span className="text-xs font-semibold tabular-nums text-ink/65">
            {loading
              ? "Checking kitchens…"
              : `${totalFound} kitchen${totalFound === 1 ? "" : "s"}`}
          </span>
        </div>

        {/* Horizontal Cuisine Chips */}
        <div
          role="group"
          aria-label="Filter by cuisine"
          className="flex gap-1.5 overflow-x-auto pb-1"
        >
          <button
            type="button"
            aria-pressed={cuisine === ""}
            onClick={() => setCuisine("")}
            className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              cuisine === ""
                ? "border-leaf bg-leaf text-on-leaf"
                : "border-ink/15 bg-surface text-ink/80 hover:bg-steel"
            }`}
          >
            All cuisines
          </button>
          {SUPPORTED_CUISINES.map((c) => {
            const active = cuisine === c;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={active}
                onClick={() => setCuisine(active ? "" : c)}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-leaf bg-leaf text-on-leaf"
                    : "border-ink/15 bg-surface text-ink/80 hover:bg-steel"
                }`}
              >
                {c}
              </button>
            );
          })}
        </div>

        {/* Quick Toggle Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-ink/10 bg-surface p-3">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink/45" />
            <input
              type="search"
              aria-label="Filter kitchens or dishes"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Filter dish or kitchen name…"
              className="w-full rounded-lg border border-ink/15 bg-steel/40 py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink/50 focus:border-leaf focus:bg-surface focus:outline-none"
            />
          </div>

          <button
            type="button"
            aria-pressed={under300}
            onClick={() => setUnder300((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums transition ${
              under300
                ? "border-leaf bg-leaf text-on-leaf"
                : "border-ink/15 bg-surface text-ink hover:bg-steel"
            }`}
          >
            Under ₹300
          </button>

          <button
            type="button"
            aria-pressed={under30Min}
            onClick={() => setUnder30Min((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums transition ${
              under30Min
                ? "border-leaf bg-leaf text-on-leaf"
                : "border-ink/15 bg-surface text-ink hover:bg-steel"
            }`}
          >
            Under 30 min
          </button>

          <button
            type="button"
            aria-pressed={rating4Plus}
            onClick={() => setRating4Plus((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums transition ${
              rating4Plus
                ? "border-leaf bg-leaf text-on-leaf"
                : "border-ink/15 bg-surface text-ink hover:bg-steel"
            }`}
          >
            <Star className="h-3 w-3 fill-marigold text-marigold" />
            4.0+
          </button>

          <button
            type="button"
            aria-pressed={spicyOnly}
            onClick={() => setSpicyOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              spicyOnly
                ? "border-chilli bg-chilli/12 text-chilli"
                : "border-ink/15 bg-surface text-ink hover:bg-steel"
            }`}
          >
            <Flame className="h-3 w-3 text-chilli" />
            Spicy
          </button>

          <button
            type="button"
            aria-pressed={showClosed}
            onClick={() => setShowClosed((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              showClosed
                ? "border-leaf bg-leaf/12 text-leaf"
                : "border-ink/15 bg-surface text-ink/75 hover:bg-steel"
            }`}
          >
            Show closed
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-lg border border-ink/15 bg-steel px-2.5 py-1.5 text-xs font-semibold text-ink hover:opacity-90"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>

        {/* Error / Skeleton / Empty / Clean Divided Rows */}
        {error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border border-chilli/35 bg-surface p-4 text-xs font-semibold text-ink"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-chilli" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadRestaurants}
              className="shrink-0 rounded-lg bg-leaf px-3 py-1.5 text-xs font-semibold text-on-leaf"
            >
              Retry
            </button>
          </div>
        ) : loading ? (
          <div className="divide-y divide-ink/10 overflow-hidden rounded-2xl border border-ink/10 bg-surface">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-4 p-4">
                <div className="h-24 w-28 shrink-0 rounded-2xl bg-steel motion-safe:animate-pulse" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-40 rounded bg-steel motion-safe:animate-pulse" />
                  <div className="h-3 w-56 rounded bg-steel/75 motion-safe:animate-pulse" />
                  <div className="h-3 w-32 rounded bg-steel/60 motion-safe:animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="rounded-2xl border border-ink/12 bg-surface px-6 py-10 text-center">
            <Store className="mx-auto h-8 w-8 text-ink/40" />
            <h3 className="mt-2.5 font-display text-base font-bold text-ink">
              {emptyReason || "No kitchens match those exact filters"}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-ink/70">
              {suggestion ||
                `Try relaxing your budget, delivery time, or spice filter—or ask Genie for alternatives in ${user.city}.`}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-leaf px-3.5 py-2 text-xs font-semibold text-on-leaf"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear filters
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onAskGenie(
                    `Find the closest match in ${user.city} safe for my diet.`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-steel px-3.5 py-2 text-xs font-semibold text-ink"
              >
                <Sparkles className="h-3.5 w-3.5 text-leaf" />
                Ask Genie instead
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="divide-y divide-ink/10 overflow-hidden rounded-2xl border border-ink/10 bg-surface shadow-sm">
              {restaurants.map((r) => (
                <article
                  key={r.id}
                  className="group flex flex-col gap-3.5 p-4 transition hover:bg-steel/35 sm:flex-row sm:items-start"
                >
                  <button
                    type="button"
                    onClick={() => onSelectRestaurant(r.id)}
                    aria-label={`Open menu for ${r.name}`}
                    className="shrink-0 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-leaf"
                  >
                    <FoodImage
                      cuisine={r.cuisine}
                      dishName={r.matching_dishes_preview?.[0]?.name}
                      alt={`${r.name} — ${r.cuisine}`}
                      closed={!r.is_open}
                      className="h-24 w-full sm:h-24 sm:w-32"
                    />
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectRestaurant(r.id)}
                          className="truncate text-left font-display text-base font-bold text-ink group-hover:text-leaf sm:text-lg"
                        >
                          {r.name}
                        </button>
                        <p className="text-xs text-ink/65">
                          {r.cuisine} · {formatPriceBand(r.price_band)} ·{" "}
                          {getCuisineTagline(r.cuisine)}
                        </p>
                      </div>

                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-leaf px-2 py-0.5 text-xs font-bold tabular-nums text-on-leaf">
                        <Star className="h-3 w-3 fill-current" />
                        {r.rating.toFixed(1)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-semibold text-ink/75">
                      <span className="inline-flex items-center gap-1 tabular-nums text-leaf">
                        <Clock className="h-3.5 w-3.5" />
                        {r.eta_minutes} min
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums text-ink/60">
                        <Navigation className="h-3 w-3" />
                        {r.distance_km} km
                      </span>
                      {r.min_dish_price != null && (
                        <span className="tabular-nums text-ink">
                          From <strong>₹{r.min_dish_price}</strong>
                        </span>
                      )}
                      {!r.is_open && (
                        <span className="font-semibold text-ink/60">
                          Opens: {r.open_hours}
                        </span>
                      )}
                    </div>

                    {r.matching_dishes_preview &&
                      r.matching_dishes_preview.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {r.matching_dishes_preview.slice(0, 3).map((d) => (
                            <span
                              key={d.id}
                              className="inline-flex items-center gap-1.5 rounded-md border border-ink/10 bg-steel/60 px-2 py-0.5 text-[11px] font-medium text-ink"
                            >
                              <span className="max-w-[160px] truncate">
                                {d.name}
                              </span>
                              <span className="font-bold tabular-nums text-ink">
                                ₹{d.price}
                              </span>
                              {d.spice_level >= 4 && (
                                <Flame
                                  aria-label="Spicy"
                                  className="h-3 w-3 fill-chilli text-chilli"
                                />
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                  </div>

                  <div className="flex shrink-0 items-center sm:self-center">
                    <button
                      type="button"
                      onClick={() => onSelectRestaurant(r.id)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-leaf/40 bg-surface px-3 py-2 text-xs font-semibold text-leaf transition group-hover:bg-leaf group-hover:text-on-leaf sm:w-auto"
                    >
                      <span>{r.is_open ? "View menu" : "Menu (closed)"}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {totalFound > restaurants.length && limit < 50 && (
              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => setLimit(50)}
                  className="rounded-lg border border-ink/15 bg-surface px-4 py-2 text-xs font-semibold tabular-nums text-ink transition hover:bg-steel"
                >
                  Show all {Math.min(50, totalFound)} matching kitchens
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
