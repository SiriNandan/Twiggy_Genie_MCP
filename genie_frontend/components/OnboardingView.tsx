"use client";

import React, { FormEvent, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  MapPin,
  ShieldCheck,
  Zap,
} from "lucide-react";
import {
  ALLERGEN_LABELS,
  DietType,
  SUPPORTED_ALLERGENS,
  SUPPORTED_CITIES,
  UserProfile,
  createDemoToken,
  formatFriendlyError,
  loginUser,
  registerUser,
  wakeBackendHealth,
} from "@/lib/api";
import { VegMark } from "./DietaryIcons";
import ThemeSwitcher from "./ThemeSwitcher";
import TiffinGenie from "./TiffinGenie";

const CITY_NOTES: Record<string, string> = {
  Bengaluru: "Indiranagar, Koramangala & darshinis",
  Mumbai: "Bandra, Colaba & tawa chaat",
  Delhi: "Connaught Place & Old Delhi tandoor",
  Hyderabad: "Jubilee Hills & slow dum handis",
  Chennai: "Mylapore & banana-leaf tiffins",
  Pune: "Koregaon Park & misal counters",
};

const DIET_OPTIONS: {
  id: DietType;
  title: string;
  subtitle: string;
  vegType: string;
  jain?: boolean;
}[] = [
  {
    id: "nonveg",
    title: "All (Veg, Egg & Non-Veg)",
    subtitle: "Show every dish across veg, egg, meat & seafood",
    vegType: "nonveg",
  },
  {
    id: "veg",
    title: "Pure Veg",
    subtitle: "Strictly vegetarian dishes only",
    vegType: "veg",
  },
  {
    id: "jain",
    title: "Jain",
    subtitle: "No root vegetables, strictly Jain-friendly",
    vegType: "veg",
    jain: true,
  },
  {
    id: "eggetarian",
    title: "Eggetarian",
    subtitle: "Vegetarian & egg dishes, no meat",
    vegType: "egg",
  },
];

const BUDGET_PRESETS = [
  { label: "₹300", value: "300" },
  { label: "₹500", value: "500" },
  { label: "₹800", value: "800" },
  { label: "No cap", value: "" },
];

export default function OnboardingView({
  onAuthenticated,
}: {
  onAuthenticated: (jwt: string, preloadedUser?: UserProfile) => Promise<void>;
}) {
  const [authTab, setAuthTab] = useState<"setup" | "login" | "register">("setup");
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [city, setCity] = useState<string>("Bengaluru");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState<string>("500");

  // Credentials for Sign In / Create Account
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    wakeBackendHealth();
  }, []);

  const parsedBudget =
    budget.trim() === "" ? null : Math.max(1, Math.round(Number(budget)));

  function toggleAllergen(alg: string) {
    setAllergens((prev) =>
      prev.includes(alg) ? prev.filter((x) => x !== alg) : [...prev, alg]
    );
  }

  async function handleInstantDemo() {
    setError(null);
    setSubmitting(true);
    try {
      const jwt = await createDemoToken({
        diet,
        allergens,
        city,
        budget: parsedBudget,
      });
      await onAuthenticated(jwt);
    } catch (err) {
      setError(formatFriendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAccountSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (
      budget.trim() !== "" &&
      (!Number.isFinite(Number(budget)) || Number(budget) < 1)
    ) {
      setError("Enter a budget of at least ₹1, or leave empty for no cap.");
      return;
    }

    setSubmitting(true);
    try {
      if (authTab === "login") {
        const res = await loginUser(email, password);
        await onAuthenticated(res.token, res.user);
      } else if (authTab === "register") {
        const res = await registerUser({
          email,
          password,
          name: name.trim() || "Bengaluru Diner",
          diet,
          allergens,
          city,
          delivery_address: deliveryAddress.trim() || null,
          budget: parsedBudget,
        });
        await onAuthenticated(res.token, res.user);
      } else {
        await handleInstantDemo();
      }
    } catch (err) {
      setError(formatFriendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-steel text-ink">
      {/* Leaf Green Top Banner */}
      <div className="bg-header text-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <TiffinGenie size="sm" onHeader />
            <div>
              <span className="font-display text-lg font-bold tracking-tight">
                Twiggy Genie
              </span>
              <span className="ml-2 hidden rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white/90 sm:inline">
                Bengaluru Tiffin Counter · MCP
              </span>
            </div>
          </div>
          <ThemeSwitcher compact onHeader />
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        {/* Primary Instant Demo Hero Card */}
        <section className="rounded-2xl border border-ink/10 bg-surface p-5 shadow-sm sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-leaf">
                <ShieldCheck className="h-4 w-4" />
                Enforced diet, Jain, allergen &amp; budget guardrails
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                Fresh tiffins, filtered for your plate.
              </h1>
              <p className="text-sm text-ink/70">
                Jump straight in with a Bengaluru Pure Veg + Peanut-safe profile,
                or customize in 3 quick steps below.
              </p>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleInstantDemo}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-leaf px-5 py-3 text-sm font-semibold text-on-leaf shadow-sm transition active:scale-[0.99] hover:opacity-95 disabled:opacity-50"
            >
              <Zap className="h-4 w-4" />
              <span>{submitting ? "Opening counter…" : "Try instant demo"}</span>
            </button>
          </div>
        </section>

        {/* Secondary Card: 3-Step Customizer OR Sign In / Create Account */}
        <section className="mt-5 rounded-2xl border border-ink/10 bg-surface p-5 shadow-sm sm:p-6">
          <div
            role="tablist"
            aria-label="Onboarding mode"
            className="mb-5 grid grid-cols-3 gap-1 rounded-lg bg-steel p-1"
          >
            {(
              [
                { id: "setup", label: "Customize (3 steps)" },
                { id: "login", label: "Sign in" },
                { id: "register", label: "Create account" },
              ] as const
            ).map((t) => {
              const active = authTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (t.id === "register" && authTab !== "register") {
                      setDiet("nonveg");
                      setAllergens([]);
                    }
                    setAuthTab(t.id);
                    setError(null);
                  }}
                  className={`rounded-md px-2.5 py-2 text-xs font-semibold transition sm:text-sm ${
                    active
                      ? "bg-surface text-ink shadow-sm"
                      : "text-ink/70 hover:text-ink"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-lg border border-chilli/35 bg-chilli/10 p-3 text-xs font-semibold text-ink"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-chilli" />
              <span>{error}</span>
            </div>
          )}

          {authTab === "setup" ? (
            <div className="space-y-5">
              {/* Step Progress Bar */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-ink/70">
                  <span>
                    Step {step} of 3:{" "}
                    <strong className="text-ink">
                      {step === 1
                        ? "Choose your city"
                        : step === 2
                        ? "Diet & allergies"
                        : "Set a meal budget"}
                    </strong>
                  </span>
                  <span className="tabular-nums">{Math.round((step / 3) * 100)}%</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[1, 2, 3].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStep(s as 1 | 2 | 3)}
                      aria-label={`Go to step ${s}`}
                      className={`h-2 rounded-full transition-colors ${
                        s <= step ? "bg-marigold" : "bg-steel"
                      }`}
                    />
                  ))}
                </div>
              </div>

              {step === 1 && (
                <div className="space-y-3">
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {SUPPORTED_CITIES.map((c) => {
                      const active = city === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCity(c)}
                          className={`flex items-start justify-between rounded-lg border p-3.5 text-left transition ${
                            active
                              ? "border-leaf bg-leaf/10"
                              : "border-ink/12 bg-surface hover:bg-steel/50"
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-1.5 font-display text-sm font-bold text-ink">
                              <MapPin className="h-3.5 w-3.5 text-leaf" />
                              {c}
                            </div>
                            <p className="mt-0.5 text-xs text-ink/65">
                              {CITY_NOTES[c]}
                            </p>
                          </div>
                          {active && <Check className="h-4 w-4 text-leaf" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div>
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink/65">
                      Dietary preference
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {DIET_OPTIONS.map((d) => {
                        const active = diet === d.id;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setDiet(d.id)}
                            className={`flex items-start justify-between rounded-lg border p-3 text-left transition ${
                              active
                                ? "border-leaf bg-leaf/10"
                                : "border-ink/12 bg-surface hover:bg-steel/50"
                            }`}
                          >
                            <div>
                              <div className="flex items-center gap-1.5 text-sm font-bold text-ink">
                                <VegMark vegType={d.vegType} jainFriendly={d.jain} />
                                <span>{d.title}</span>
                              </div>
                              <p className="mt-0.5 text-xs text-ink/65">
                                {d.subtitle}
                              </p>
                            </div>
                            {active && <Check className="h-4 w-4 text-leaf" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink/65">
                      Block allergens (hard guardrail)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {SUPPORTED_ALLERGENS.map((alg) => {
                        const active = allergens.includes(alg);
                        return (
                          <button
                            key={alg}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleAllergen(alg)}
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
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {BUDGET_PRESETS.map((p) => {
                      const active = budget === p.value;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setBudget(p.value)}
                          className={`rounded-lg border px-3 py-2.5 text-sm font-bold tabular-nums transition ${
                            active
                              ? "border-leaf bg-leaf text-on-leaf"
                              : "border-ink/15 bg-surface text-ink hover:bg-steel"
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                  <div>
                    <label
                      htmlFor="ob-custom-budget"
                      className="mb-1 block text-xs font-semibold text-ink/70"
                    >
                      Or enter custom budget (₹, including GST &amp; delivery)
                    </label>
                    <input
                      id="ob-custom-budget"
                      type="number"
                      min={1}
                      placeholder="Leave empty for no default cap"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      className="w-full rounded-lg border border-ink/20 bg-surface px-3 py-2 text-sm tabular-nums text-ink focus:border-leaf focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Step Controls: Back + Next / Launch */}
              <div className="flex items-center justify-between border-t border-ink/10 pt-4">
                <button
                  type="button"
                  disabled={step === 1 || submitting}
                  onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3) : s))}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-steel disabled:opacity-40"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </button>

                {step < 3 ? (
                  <button
                    type="button"
                    onClick={() => setStep((s) => (s < 3 ? ((s + 1) as 1 | 2 | 3) : s))}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-leaf px-4 py-2 text-xs font-semibold text-on-leaf transition hover:opacity-95"
                  >
                    Next
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleInstantDemo}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-leaf px-5 py-2.5 text-xs font-semibold text-on-leaf transition hover:opacity-95 disabled:opacity-50"
                  >
                    <span>
                      {submitting
                        ? "Starting…"
                        : `Start ordering in ${city}`}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleAccountSubmit} className="space-y-4">
              {authTab === "register" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="ob-name"
                      className="mb-1 block text-xs font-semibold text-ink/75"
                    >
                      Full name
                    </label>
                    <input
                      id="ob-name"
                      type="text"
                      required
                      placeholder="e.g. Siri Nandan"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-lg border border-ink/20 bg-surface px-3 py-2 text-sm text-ink focus:border-leaf focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ob-reg-city"
                      className="mb-1 block text-xs font-semibold text-ink/75"
                    >
                      City
                    </label>
                    <select
                      id="ob-reg-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-lg border border-ink/20 bg-surface px-3 py-2 text-sm text-ink focus:border-leaf focus:outline-none"
                    >
                      {SUPPORTED_CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ob-email"
                    className="mb-1 block text-xs font-semibold text-ink/75"
                  >
                    Email
                  </label>
                  <input
                    id="ob-email"
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-ink/20 bg-surface px-3 py-2 text-sm text-ink focus:border-leaf focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ob-password"
                    className="mb-1 block text-xs font-semibold text-ink/75"
                  >
                    Password
                  </label>
                  <input
                    id="ob-password"
                    type="password"
                    required
                    minLength={6}
                    placeholder="At least 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-ink/20 bg-surface px-3 py-2 text-sm text-ink focus:border-leaf focus:outline-none"
                  />
                </div>
              </div>

              {authTab === "register" && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="ob-reg-diet"
                        className="mb-1 block text-xs font-semibold text-ink/75"
                      >
                        Dietary profile
                      </label>
                      <select
                        id="ob-reg-diet"
                        value={diet}
                        onChange={(e) => setDiet(e.target.value as DietType)}
                        className="w-full rounded-lg border border-ink/20 bg-surface px-3 py-2 text-sm text-ink focus:border-leaf focus:outline-none"
                      >
                        {DIET_OPTIONS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="ob-reg-addr"
                        className="mb-1 block text-xs font-semibold text-ink/75"
                      >
                        Delivery address (optional)
                      </label>
                      <input
                        id="ob-reg-addr"
                        type="text"
                        placeholder={`Central ${city}, India`}
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        className="w-full rounded-lg border border-ink/20 bg-surface px-3 py-2 text-sm text-ink focus:border-leaf focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-ink/75">
                      <span>Allergies to block</span>
                      {allergens.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setAllergens([])}
                          className="text-[11px] font-semibold text-leaf hover:underline"
                        >
                          Clear all (None)
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        aria-pressed={allergens.length === 0}
                        onClick={() => setAllergens([])}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          allergens.length === 0
                            ? "border-leaf bg-leaf text-on-leaf"
                            : "border-ink/15 bg-surface text-ink"
                        }`}
                      >
                        None
                      </button>
                      {SUPPORTED_ALLERGENS.map((alg) => {
                        const active = allergens.includes(alg);
                        return (
                          <button
                            key={alg}
                            type="button"
                            onClick={() => toggleAllergen(alg)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                              active
                                ? "border-leaf bg-leaf text-on-leaf"
                                : "border-ink/15 bg-surface text-ink"
                            }`}
                          >
                            {ALLERGEN_LABELS[alg] || alg}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-leaf px-4 py-2.5 text-sm font-semibold text-on-leaf transition hover:opacity-95 disabled:opacity-50"
              >
                <span>
                  {submitting
                    ? "Signing in…"
                    : authTab === "login"
                    ? "Sign in to Twiggy Genie"
                    : "Create account & start ordering"}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
