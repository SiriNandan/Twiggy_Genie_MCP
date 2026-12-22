"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Sparkles, ShieldCheck } from "lucide-react";
import {
  CartState,
  OrderState,
  UserProfile,
  createDemoToken,
  fetchCart,
  fetchMe,
  fetchOrders,
  loginUser,
  registerUser,
} from "@/lib/api";
import ProfileBar from "@/components/ProfileBar";
import ChatPanel from "@/components/ChatPanel";
import CartSidebar from "@/components/CartSidebar";
import OrderTracker from "@/components/OrderTracker";

const EMPTY_CART: CartState = {
  restaurant: null,
  items: [],
  subtotal: 0,
  delivery_fee: 0,
  taxes: 0,
  estimated_total: 0,
  eta_minutes: null,
};

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartState>(EMPTY_CART);
  const [activeOrder, setActiveOrder] = useState<OrderState | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [externalPrompt, setExternalPrompt] = useState<string | null>(null);

  // Auth form state
  const [authMode, setAuthMode] = useState<"demo" | "login" | "register">("demo");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("Siri");
  const [diet, setDiet] = useState("veg");
  const [city, setCity] = useState("Bengaluru");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState<string>("500");
  const [authError, setAuthError] = useState<string | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(false);

  const hydrateSession = useCallback(async (jwt: string) => {
    const [me, c, ords] = await Promise.all([
      fetchMe(jwt),
      fetchCart(jwt),
      fetchOrders(jwt),
    ]);
    setToken(jwt);
    setUser(me);
    setCart(c);
    setActiveOrder(ords.orders[0] || null);
    localStorage.setItem("twiggy_token", jwt);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("twiggy_token");
    if (saved) {
      hydrateSession(saved).catch(() => localStorage.removeItem("twiggy_token"));
    }
  }, [hydrateSession]);

  async function handleStartDemo(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setLoadingAuth(true);
    try {
      const jwt = await createDemoToken({
        diet,
        allergens,
        city,
        budget: budget ? Number(budget) : null,
      });
      await hydrateSession(jwt);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to start session");
    } finally {
      setLoadingAuth(false);
    }
  }

  async function handleCredentialSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setLoadingAuth(true);
    try {
      const res =
        authMode === "login"
          ? await loginUser(email, password)
          : await registerUser({
              email,
              password,
              name,
              diet,
              allergens,
              city,
              budget: budget ? Number(budget) : null,
            });
      await hydrateSession(res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoadingAuth(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem("twiggy_token");
    setToken(null);
    setUser(null);
    setCart(EMPTY_CART);
    setActiveOrder(null);
    setSessionId(null);
  }

  if (!token || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 font-black text-slate-950">
              TG
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Twiggy Genie</h1>
              <p className="text-xs text-slate-400">
                AI-Native Commerce · MCP Streamable HTTP
              </p>
            </div>
          </div>

          <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-slate-950 p-1 text-xs">
            {(["demo", "login", "register"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setAuthMode(m)}
                className={`rounded-lg py-2 font-semibold capitalize transition ${
                  authMode === m
                    ? "bg-orange-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {m === "demo" ? "Instant Demo" : m}
              </button>
            ))}
          </div>

          {authError && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {authError}
            </div>
          )}

          {authMode === "demo" ? (
            <form onSubmit={handleStartDemo} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-slate-400">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  >
                    {["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"].map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  >
                    {["veg", "jain", "eggetarian", "nonveg"].map((d) => (
                      <option key={d} value={d}>
                        {d.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-slate-400">
                  Declared Allergens (Hard Backend Guardrail)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {["peanut", "tree_nut", "shellfish", "dairy", "egg", "gluten", "soy"].map(
                    (alg) => {
                      const active = allergens.includes(alg);
                      return (
                        <button
                          key={alg}
                          type="button"
                          onClick={() =>
                            setAllergens((prev) =>
                              active ? prev.filter((x) => x !== alg) : [...prev, alg]
                            )
                          }
                          className={`rounded-full px-2.5 py-1 font-medium ${
                            active
                              ? "border border-rose-500/60 bg-rose-500/20 text-rose-200"
                              : "border border-slate-800 bg-slate-950 text-slate-400"
                          }`}
                        >
                          {alg}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-slate-400">
                  Target Budget (Rs.)
                </label>
                <input
                  type="number"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                />
              </div>

              <button
                type="submit"
                disabled={loadingAuth}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 py-3 text-sm font-bold text-slate-950 shadow-lg hover:opacity-95"
              >
                <Sparkles className="h-4 w-4" />
                {loadingAuth ? "Creating Isolated Session..." : "Launch Genie"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleCredentialSubmit} className="space-y-3 text-xs">
              {authMode === "register" && (
                <div>
                  <label className="mb-1 block text-slate-400">Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-slate-400">Email</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Password</label>
                <input
                  required
                  type="password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={loadingAuth}
                className="w-full rounded-xl bg-orange-500 py-3 text-sm font-bold text-slate-950 hover:bg-orange-400"
              >
                {loadingAuth
                  ? "Please wait..."
                  : authMode === "login"
                  ? "Sign In"
                  : "Create Account"}
              </button>
            </form>
          )}

          <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Deterministic backend guardrails & per-user MCP isolation active
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen">
      <ProfileBar
        user={user}
        token={token}
        onUserUpdated={setUser}
        onLogout={handleLogout}
      />

      <main className="mx-auto grid max-w-7xl gap-4 p-4 lg:grid-cols-12">
        <section className="lg:col-span-8">
          <ChatPanel
            token={token}
            sessionId={sessionId}
            onSessionId={setSessionId}
            onCartUpdate={setCart}
            onOrderUpdate={setActiveOrder}
            externalPrompt={externalPrompt}
            onExternalPromptConsumed={() => setExternalPrompt(null)}
          />
        </section>

        <aside className="space-y-4 lg:col-span-4">
          <CartSidebar
            cart={cart}
            token={token}
            onCartChange={setCart}
            onAskPreview={() =>
              setExternalPrompt(
                "Please preview my current cart and show the total and confirmation details."
              )
            }
          />
          <OrderTracker
            order={activeOrder}
            token={token}
            onOrderUpdated={setActiveOrder}
          />
        </aside>
      </main>
    </div>
  );
}
