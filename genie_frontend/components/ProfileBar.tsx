"use client";

import React, { FormEvent, useEffect, useState } from "react";
import {
  Check,
  Copy,
  LogOut,
  MapPin,
  Search,
  SlidersHorizontal,
  User as UserIcon,
  X,
} from "lucide-react";
import {
  ALLERGEN_LABELS,
  API_BASE,
  CartState,
  DIET_LABELS,
  DietType,
  SUPPORTED_ALLERGENS,
  SUPPORTED_CITIES,
  SUPPORTED_DIETS,
  UserProfile,
  formatFriendlyError,
  isCartItemDietCompatible,
  updateProfile,
} from "@/lib/api";
import { VegMark } from "./DietaryIcons";
import ThemeSwitcher from "./ThemeSwitcher";
import TiffinGenie, { GenieMood } from "./TiffinGenie";

export type AppViewMode = "explore" | "chat" | "orders";

const SHORT_DIET_LABELS: Record<DietType, string> = {
  veg: "Veg",
  jain: "Jain",
  eggetarian: "Egg",
  nonveg: "Non-Veg",
};

export default function ProfileBar({
  user,
  token,
  cart,
  activeTab,
  onSelectTab,
  onSearchCraving,
  genieMood,
  genieStatusText,
  onUserUpdated,
  onDietConflictNotice,
  onLogout,
}: {
  user: UserProfile;
  token: string;
  cart: CartState;
  activeTab: AppViewMode;
  onSelectTab: (tab: AppViewMode) => void;
  onSearchCraving: (craving: string) => void;
  genieMood: GenieMood;
  genieStatusText?: string;
  onUserUpdated: (u: UserProfile) => void;
  onDietConflictNotice?: (msg: string | null) => void;
  onLogout: () => void;
}) {
  const [cravingText, setCravingText] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const [draftName, setDraftName] = useState(user.name);
  const [draftCity, setDraftCity] = useState(user.city);
  const [draftDiet, setDraftDiet] = useState<DietType>(user.diet);
  const [draftAllergens, setDraftAllergens] = useState<string[]>(user.allergens);
  const [draftAddress, setDraftAddress] = useState(user.delivery_address);
  const [draftBudget, setDraftBudget] = useState(
    user.budget != null ? String(user.budget) : ""
  );

  useEffect(() => {
    setDraftName(user.name);
    setDraftCity(user.city);
    setDraftDiet(user.diet);
    setDraftAllergens(user.allergens);
    setDraftAddress(user.delivery_address);
    setDraftBudget(user.budget != null ? String(user.budget) : "");
  }, [user]);

  useEffect(() => {
    if (!filtersOpen && !profileOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setFiltersOpen(false);
        setProfileOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filtersOpen, profileOpen]);

  function checkCartDietConflicts(nextDiet: DietType) {
    const incompatible = cart.items.filter(
      (it) => !isCartItemDietCompatible(nextDiet, it)
    );
    if (incompatible.length > 0) {
      const names = incompatible.map((i) => i.name).join(", ");
      onDietConflictNotice?.(
        `${incompatible.length} dish${
          incompatible.length === 1 ? "" : "es"
        } in your tiffin (${names}) no longer fit your ${
          DIET_LABELS[nextDiet]
        } setting—remove or replace before ordering.`
      );
    } else {
      onDietConflictNotice?.(null);
    }
  }

  async function handleQuickDietSwitch(nextDiet: DietType) {
    if (nextDiet === user.diet || saving) return;
    setSaving(true);
    try {
      const updated = await updateProfile(token, { diet: nextDiet });
      onUserUpdated(updated);
      checkCartDietConflicts(nextDiet);
    } catch (err) {
      onDietConflictNotice?.(formatFriendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickCityChange(nextCity: string) {
    if (nextCity === user.city || saving) return;
    setSaving(true);
    try {
      const updated = await updateProfile(token, { city: nextCity });
      onUserUpdated(updated);
    } catch (err) {
      onDietConflictNotice?.(formatFriendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSheet(e: FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(false);
    const trimmedBudget = draftBudget.trim();
    if (
      trimmedBudget !== "" &&
      (!Number.isFinite(Number(trimmedBudget)) || Number(trimmedBudget) < 1)
    ) {
      setSaveError("Budget must be at least ₹1, or leave empty for no cap.");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateProfile(token, {
        name: draftName.trim() || user.name,
        city: draftCity,
        diet: draftDiet,
        allergens: draftAllergens,
        delivery_address: draftAddress.trim() || undefined,
        budget: trimmedBudget === "" ? null : Math.round(Number(trimmedBudget)),
      });
      onUserUpdated(updated);
      checkCartDietConflicts(updated.diet);
      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        setFiltersOpen(false);
        setProfileOpen(false);
      }, 600);
    } catch (err) {
      setSaveError(formatFriendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  function handleCravingSubmit(e: FormEvent) {
    e.preventDefault();
    const q = cravingText.trim();
    if (!q) return;
    onSearchCraving(q);
    setCravingText("");
  }

  function copyMcpConfig() {
    const snippet = JSON.stringify(
      {
        mcpServers: {
          "twiggy-genie": {
            url: `${API_BASE}/mcp`,
            headers: { Authorization: `Bearer ${token}` },
          },
        },
      },
      null,
      2
    );
    navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }

  const activeFilterCount =
    user.allergens.length + (user.budget != null ? 1 : 0);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-black/15 bg-header text-white shadow-sm">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-2.5 px-3 py-2.5 sm:px-5">
          {/* Logo */}
          <button
            type="button"
            onClick={() => onSelectTab("explore")}
            className="flex shrink-0 items-center gap-2 rounded-lg text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <TiffinGenie
              mood={genieMood}
              size="sm"
              statusText={genieStatusText}
              onHeader
            />
            <div className="leading-tight">
              <div className="font-display text-base font-bold tracking-tight sm:text-lg">
                Twiggy Genie
              </div>
              <div className="hidden text-[11px] text-white/75 xl:block">
                {genieStatusText || "Tiffin counter"}
              </div>
            </div>
          </button>

          {/* Location Selector */}
          <div className="flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white">
            <MapPin className="h-3.5 w-3.5 text-marigold" />
            <label htmlFor="header-city-select" className="sr-only">
              Delivery city
            </label>
            <select
              id="header-city-select"
              value={user.city}
              disabled={saving}
              onChange={(e) => handleQuickCityChange(e.target.value)}
              className="cursor-pointer bg-transparent font-semibold text-white focus:outline-none"
            >
              {SUPPORTED_CITIES.map((c) => (
                <option key={c} value={c} className="bg-surface text-ink">
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Search a Craving Bar */}
          <form
            onSubmit={handleCravingSubmit}
            className="order-last flex w-full flex-1 items-center gap-1.5 md:order-none md:w-auto"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink/50" />
              <input
                type="search"
                value={cravingText}
                onChange={(e) => setCravingText(e.target.value)}
                placeholder={`Search a craving in ${user.city}… (e.g. "spicy dosa under ₹300")`}
                aria-label="Search a craving"
                className="w-full rounded-lg border border-white/20 bg-surface py-1.5 pl-8 pr-3 text-xs font-medium text-ink placeholder:text-ink/50 focus:outline-none focus:ring-2 focus:ring-marigold sm:text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={!cravingText.trim()}
              className="shrink-0 rounded-lg bg-marigold px-3 py-1.5 text-xs font-bold text-[#17211C] transition hover:opacity-95 disabled:opacity-45 sm:py-2"
            >
              Ask Genie
            </button>
          </form>

          {/* Quick Diet Switch + Dietary Filters Sheet Trigger + Profile */}
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <div
              role="group"
              aria-label="Quick diet switch"
              className="hidden items-center gap-0.5 rounded-lg border border-white/20 bg-white/10 p-0.5 sm:inline-flex"
            >
              {SUPPORTED_DIETS.map((d) => {
                const active = user.diet === d;
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={saving}
                    aria-pressed={active}
                    onClick={() => handleQuickDietSwitch(d)}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition ${
                      active
                        ? "bg-white text-[#14532D] shadow-sm"
                        : "text-white/85 hover:text-white"
                    }`}
                  >
                    <VegMark
                      vegType={
                        d === "eggetarian"
                          ? "egg"
                          : d === "nonveg"
                          ? "nonveg"
                          : "veg"
                      }
                      jainFriendly={d === "jain"}
                    />
                    <span>{SHORT_DIET_LABELS[d]}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setSaveError(null);
                setFiltersOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Dietary filters</span>
              <span className="inline sm:hidden">{SHORT_DIET_LABELS[user.diet]}</span>
              {activeFilterCount > 0 && (
                <span className="rounded-md bg-marigold px-1.5 py-0.2 text-[11px] font-bold tabular-nums text-[#17211C]">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <div className="hidden lg:block">
              <ThemeSwitcher compact onHeader />
            </div>

            <button
              type="button"
              onClick={() => {
                setSaveError(null);
                setProfileOpen(true);
              }}
              aria-label="Account & MCP profile"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <UserIcon className="h-3.5 w-3.5" />
              <span className="hidden max-w-[96px] truncate xl:inline">
                {user.name}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Dietary Filters Sheet (Diet, Allergens, Meal Budget) */}
      {filtersOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFiltersOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dietary-filters-title"
            className="flex h-full w-full max-w-md flex-col justify-between overflow-y-auto rounded-l-2xl border-l border-ink/15 bg-surface p-5 text-ink shadow-2xl"
          >
            <form id="dietary-sheet-form" onSubmit={handleSaveSheet} className="space-y-5">
              <div className="flex items-start justify-between border-b border-ink/10 pb-3.5">
                <div>
                  <h2
                    id="dietary-filters-title"
                    className="font-display text-lg font-bold text-ink"
                  >
                    Dietary filters &amp; allergens
                  </h2>
                  <p className="text-xs text-ink/65">
                    Enforced in code across Explore, Genie chat, and `/mcp`.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  aria-label="Close dietary filters"
                  className="rounded-lg border border-ink/15 bg-steel p-1.5 text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {saveError && (
                <div className="rounded-lg border border-chilli/35 bg-chilli/10 p-3 text-xs font-semibold text-chilli">
                  {saveError}
                </div>
              )}

              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink/65">
                  Diet
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {SUPPORTED_DIETS.map((d) => {
                    const active = draftDiet === d;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDraftDiet(d)}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-xs font-semibold transition ${
                          active
                            ? "border-leaf bg-leaf/10 text-ink"
                            : "border-ink/15 bg-surface text-ink/80 hover:bg-steel"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <VegMark
                            vegType={
                              d === "eggetarian"
                                ? "egg"
                                : d === "nonveg"
                                ? "nonveg"
                                : "veg"
                            }
                            jainFriendly={d === "jain"}
                          />
                          {DIET_LABELS[d]}
                        </span>
                        {active && <Check className="h-3.5 w-3.5 text-leaf" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-ink/65">
                  <span>Allergens to block</span>
                  <span className="tabular-nums text-leaf">
                    {draftAllergens.length} active
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {SUPPORTED_ALLERGENS.map((alg) => {
                    const active = draftAllergens.includes(alg);
                    return (
                      <button
                        key={alg}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setDraftAllergens((prev) =>
                            prev.includes(alg)
                              ? prev.filter((x) => x !== alg)
                              : [...prev, alg]
                          )
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-leaf bg-leaf text-on-leaf"
                            : "border-ink/15 bg-surface text-ink hover:bg-steel"
                        }`}
                      >
                        {active && <Check className="h-3.5 w-3.5" />}
                        {ALLERGEN_LABELS[alg] || alg}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="sheet-budget"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink/65"
                >
                  Soft meal budget (₹)
                </label>
                <input
                  id="sheet-budget"
                  type="number"
                  min={1}
                  placeholder="No default cap"
                  value={draftBudget}
                  onChange={(e) => setDraftBudget(e.target.value)}
                  className="w-full rounded-lg border border-ink/20 bg-surface px-3 py-2 text-sm tabular-nums text-ink focus:border-leaf focus:outline-none"
                />
              </div>

              <div className="lg:hidden">
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink/65">
                  Appearance
                </div>
                <ThemeSwitcher />
              </div>
            </form>

            <div className="mt-6 flex items-center justify-end gap-2 border-t border-ink/10 pt-4">
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="rounded-lg border border-ink/15 bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-steel"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="dietary-sheet-form"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-leaf px-4 py-2 text-xs font-semibold text-on-leaf hover:opacity-95 disabled:opacity-50"
              >
                {saveSuccess ? "Saved!" : saving ? "Saving…" : "Apply filters"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Profile, Delivery Address & MCP Config Sheet */}
      {profileOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProfileOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-sheet-title"
            className="flex h-full w-full max-w-md flex-col justify-between overflow-y-auto rounded-l-2xl border-l border-ink/15 bg-surface p-5 text-ink shadow-2xl"
          >
            <form id="profile-sheet-form" onSubmit={handleSaveSheet} className="space-y-4">
              <div className="flex items-start justify-between border-b border-ink/10 pb-3.5">
                <div>
                  <h2
                    id="profile-sheet-title"
                    className="font-display text-lg font-bold text-ink"
                  >
                    Profile &amp; MCP connection
                  </h2>
                  <p className="text-xs text-ink/65">
                    {user.email || "Demo / Eval session"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileOpen(false)}
                  aria-label="Close profile sheet"
                  className="rounded-lg border border-ink/15 bg-steel p-1.5 text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {saveError && (
                <div className="rounded-lg border border-chilli/35 bg-chilli/10 p-3 text-xs font-semibold text-chilli">
                  {saveError}
                </div>
              )}

              <div>
                <label
                  htmlFor="prof-name"
                  className="mb-1 block text-xs font-semibold text-ink/75"
                >
                  Name
                </label>
                <input
                  id="prof-name"
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full rounded-lg border border-ink/20 bg-surface px-3 py-2 text-sm text-ink focus:border-leaf focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="prof-addr"
                  className="mb-1 block text-xs font-semibold text-ink/75"
                >
                  Delivery address (pinned for all orders)
                </label>
                <input
                  id="prof-addr"
                  type="text"
                  value={draftAddress}
                  onChange={(e) => setDraftAddress(e.target.value)}
                  className="w-full rounded-lg border border-ink/20 bg-surface px-3 py-2 text-sm text-ink focus:border-leaf focus:outline-none"
                />
              </div>

              <div className="rounded-2xl border border-ink/12 bg-steel/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-ink">
                      Connect Claude / Cursor / MCP Inspector
                    </div>
                    <p className="text-[11px] text-ink/65">
                      Streamable HTTP `/mcp` with your Bearer token
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={copyMcpConfig}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-leaf px-3 py-1.5 text-xs font-semibold text-on-leaf"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy `/mcp` JSON
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>

            <div className="mt-6 flex items-center justify-between border-t border-ink/10 pt-4">
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-chilli/35 px-3 py-2 text-xs font-semibold text-chilli hover:bg-chilli/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
              <button
                type="submit"
                form="profile-sheet-form"
                disabled={saving}
                className="rounded-lg bg-leaf px-4 py-2 text-xs font-semibold text-on-leaf hover:opacity-95 disabled:opacity-50"
              >
                {saveSuccess ? "Saved!" : saving ? "Saving…" : "Save profile"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
