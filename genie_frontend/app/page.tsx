"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Compass,
  Package,
  ShoppingBag,
  Sparkles,
  WifiOff,
  X,
} from "lucide-react";
import {
  ApiError,
  CartState,
  ChatSessionSummary,
  OrderPreview,
  OrderState,
  UserProfile,
  fetchCart,
  fetchMe,
  fetchOrders,
  formatFriendlyError,
  mutateCartItem,
} from "@/lib/api";
import OnboardingView from "@/components/OnboardingView";
import ProfileBar, { AppViewMode } from "@/components/ProfileBar";
import RestaurantBrowser from "@/components/RestaurantBrowser";
import RestaurantMenuView from "@/components/RestaurantMenuView";
import ReplaceCartDialog, {
  PendingReplaceCartAction,
} from "@/components/ReplaceCartDialog";
import ChatPanel from "@/components/ChatPanel";
import CartSidebar, { FREE_DELIVERY_THRESHOLD } from "@/components/CartSidebar";
import HistorySidebar from "@/components/HistorySidebar";
import OrderConfirmationModal from "@/components/OrderConfirmationModal";
import OrderTracker from "@/components/OrderTracker";
import { GenieMood } from "@/components/TiffinGenie";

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
  const [orders, setOrders] = useState<OrderState[]>([]);
  const [activeOrder, setActiveOrder] = useState<OrderState | null>(null);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [externalPrompt, setExternalPrompt] = useState<string | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [isOffline, setIsOffline] = useState(false);

  // Navigation, cart mutation & order confirmation state
  const [activeTab, setActiveTab] = useState<AppViewMode>("explore");
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<
    string | null
  >(null);
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [pendingReplace, setPendingReplace] =
    useState<PendingReplaceCartAction | null>(null);
  const [replacingCart, setReplacingCart] = useState(false);
  const [uiNotice, setUiNotice] = useState<string | null>(null);
  const [dietConflictNotice, setDietConflictNotice] = useState<string | null>(
    null
  );
  const [liveGenieMood, setLiveGenieMood] = useState<GenieMood | null>(null);
  const [liveGenieText, setLiveGenieText] = useState<string | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Order Confirmation Modal state
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [preloadedPreview, setPreloadedPreview] = useState<OrderPreview | null>(
    null
  );

  // Browser online/offline status listener
  useEffect(() => {
    setIsOffline(typeof navigator !== "undefined" && !navigator.onLine);
    const handleOffline = () => setIsOffline(true);
    const handleOnline = () => setIsOffline(false);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  const hydrateSession = useCallback(
    async (jwt: string, preloadedUser?: UserProfile) => {
      const [me, c, ords] = await Promise.all([
        preloadedUser ? Promise.resolve(preloadedUser) : fetchMe(jwt),
        fetchCart(jwt),
        fetchOrders(jwt),
      ]);
      setToken(jwt);
      setUser(me);
      setCart(c);
      setOrders(ords.orders);
      setActiveOrder(ords.orders[0] || null);
      localStorage.setItem("twiggy_token", jwt);
    },
    []
  );

  useEffect(() => {
    const saved = localStorage.getItem("twiggy_token");
    if (!saved) {
      setBootstrapping(false);
      return;
    }
    hydrateSession(saved)
      .catch(() => localStorage.removeItem("twiggy_token"))
      .finally(() => setBootstrapping(false));
  }, [hydrateSession]);

  function handleLogout() {
    localStorage.removeItem("twiggy_token");
    setToken(null);
    setUser(null);
    setCart(EMPTY_CART);
    setOrders([]);
    setActiveOrder(null);
    setSessions([]);
    setSessionId(null);
    setSelectedRestaurantId(null);
    setPendingReplace(null);
    setConfirmModalOpen(false);
    setPreloadedPreview(null);
    setUiNotice(null);
    setDietConflictNotice(null);
    setActiveTab("explore");
  }

  function handleAskGenie(prompt: string) {
    setActiveTab("chat");
    setExternalPrompt(prompt);
  }

  const upsertOrder = useCallback((updated: OrderState) => {
    setActiveOrder(updated);
    setOrders((prev) => {
      const exists = prev.some((o) => o.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((o) => (o.id === updated.id ? updated : o));
    });
  }, []);

  const handleOrdersLoaded = useCallback((list: OrderState[]) => {
    setOrders(list);
    setActiveOrder((prev) => prev || list[0] || null);
  }, []);

  async function handleOrderPlacedFromModal(placed: OrderState) {
    upsertOrder(placed);
    setConfirmModalOpen(false);
    setPreloadedPreview(null);
    if (token) {
      const [freshCart, freshMe] = await Promise.all([
        fetchCart(token).catch(() => EMPTY_CART),
        fetchMe(token).catch(() => null),
      ]);
      setCart(freshCart);
      if (freshMe) setUser(freshMe);
    } else {
      setCart(EMPTY_CART);
    }
  }

  async function handleMutateDish(opts: {
    dishId: string;
    dishName: string;
    restaurantName?: string;
    quantity: number;
    setQuantity?: boolean;
  }) {
    if (!token) return;
    setBusyDishId(opts.dishId);
    setUiNotice(null);
    try {
      const updated = await mutateCartItem(token, {
        dish_id: opts.dishId,
        quantity: Math.max(0, opts.quantity),
        set_quantity: opts.setQuantity,
      });
      setCart(updated);
    } catch (err) {
      if (err instanceof ApiError && err.code === "DIFFERENT_RESTAURANT_IN_CART") {
        setPendingReplace({
          dishId: opts.dishId,
          dishName: opts.dishName,
          newRestaurantName: opts.restaurantName,
          quantity: Math.max(1, opts.quantity),
          setQuantity: opts.setQuantity,
        });
      } else {
        setUiNotice(formatFriendlyError(err));
      }
    } finally {
      setBusyDishId(null);
    }
  }

  async function handleConfirmReplaceCart() {
    if (!token || !pendingReplace) return;
    setReplacingCart(true);
    setUiNotice(null);
    try {
      const updated = await mutateCartItem(token, {
        dish_id: pendingReplace.dishId,
        quantity: pendingReplace.quantity,
        set_quantity: pendingReplace.setQuantity,
        replace_cart: true,
      });
      setCart(updated);
      setPendingReplace(null);
    } catch (err) {
      setUiNotice(formatFriendlyError(err));
      setPendingReplace(null);
    } finally {
      setReplacingCart(false);
    }
  }

  function openCheckoutPreview(existingPreview?: OrderPreview) {
    setPreloadedPreview(existingPreview || null);
    setConfirmModalOpen(true);
  }

  const derivedMood: GenieMood =
    confirmModalOpen
      ? "preview"
      : liveGenieMood ||
        (activeOrder &&
        activeOrder.status !== "DELIVERED" &&
        activeOrder.status !== "CANCELLED"
          ? "delivering"
          : cart.items.length > 0
          ? "cart"
          : user && user.allergens.length > 0
          ? "guardrail"
          : "idle");

  const derivedStatusText =
    confirmModalOpen
      ? "Not ordered yet — awaiting confirmation"
      : liveGenieText ||
        (activeOrder &&
        activeOrder.status !== "DELIVERED" &&
        activeOrder.status !== "CANCELLED"
          ? `Order ${activeOrder.status.replaceAll("_", " ").toLowerCase()}`
          : cart.items.length > 0
          ? `${cart.items.reduce((acc, i) => acc + i.quantity, 0)} items in tiffin`
          : "Tiffin counter");

  if (bootstrapping) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-steel text-ink">
        <p className="font-display text-base font-bold text-ink/75">
          Opening Twiggy Genie counter…
        </p>
      </main>
    );
  }

  if (!token || !user) {
    return <OnboardingView onAuthenticated={hydrateSession} />;
  }

  const totalCartItems = cart.items.reduce((acc, i) => acc + i.quantity, 0);
  const liveOrderCount = orders.filter(
    (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
  ).length;

  return (
    <div className="min-h-screen bg-steel pb-32 text-ink lg:pb-8">
      <ProfileBar
        user={user}
        token={token}
        cart={cart}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === "explore") setSelectedRestaurantId(null);
        }}
        onSearchCraving={handleAskGenie}
        genieMood={derivedMood}
        genieStatusText={derivedStatusText}
        onUserUpdated={setUser}
        onDietConflictNotice={setDietConflictNotice}
        onLogout={handleLogout}
      />

      {/* Offline Banner */}
      {isOffline && (
        <div
          role="status"
          className="border-b border-marigold/40 bg-marigold/20 px-4 py-2 text-center text-xs font-semibold text-ink"
        >
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5" />
            You appear to be offline — actions will resume as soon as your
            connection returns.
          </span>
        </div>
      )}

      {/* Diet Conflict or UI Error Banner */}
      {(dietConflictNotice || uiNotice) && (
        <div className="mx-auto max-w-[1440px] space-y-2 px-3 pt-3 sm:px-5">
          {dietConflictNotice && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl border border-chilli/40 bg-surface px-4 py-2.5 text-xs font-semibold text-ink shadow-sm"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-chilli" />
                <span>{dietConflictNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setDietConflictNotice(null)}
                aria-label="Dismiss diet conflict notice"
                className="rounded-lg p-1 text-ink/60 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {uiNotice && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl border border-chilli/40 bg-surface px-4 py-2.5 text-xs font-semibold text-ink shadow-sm"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-chilli" />
                <span>{uiNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setUiNotice(null)}
                aria-label="Dismiss notice"
                className="rounded-lg p-1 text-ink/60 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3-Pane Desktop Shell: [260px History Rail | 1fr Explore/Genie | 340px Tiffin & Order] */}
      <main className="mx-auto grid max-w-[1440px] gap-4 p-3 sm:px-5 sm:py-4 lg:grid-cols-[260px_minmax(0,1fr)_340px]">
        {/* Left 260px Rail — Always Reachable on Desktop */}
        <aside className="hidden lg:block">
          <div className="sticky top-[70px]">
            <HistorySidebar
              token={token}
              sessions={sessions}
              activeSessionId={sessionId}
              orders={orders}
              activeOrderId={activeOrder?.id || null}
              onSessionsLoaded={setSessions}
              onOrdersLoaded={handleOrdersLoaded}
              onSelectSession={(sid) => {
                setSessionId(sid);
                setActiveTab("chat");
              }}
              onStartNewChat={() => {
                setSessionId(null);
                setActiveTab("chat");
              }}
              onSelectOrder={(ord) => setActiveOrder(ord)}
            />
          </div>
        </aside>

        {/* Center Workspace: Explore Kitchens / Menu / Ask Genie (+ Mobile Orders & History) */}
        <section className="min-w-0 space-y-3">
          {/* Desktop Mode Switcher */}
          <div className="hidden items-center justify-between rounded-xl border border-ink/10 bg-surface p-1.5 shadow-sm lg:flex">
            <div className="inline-flex gap-1">
              <button
                type="button"
                onClick={() => setActiveTab("explore")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === "explore" || activeTab === "orders"
                    ? "bg-leaf text-on-leaf"
                    : "text-ink/75 hover:bg-steel"
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                Explore kitchens
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("chat")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === "chat"
                    ? "bg-leaf text-on-leaf"
                    : "text-ink/75 hover:bg-steel"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask Genie
              </button>
            </div>

            {selectedRestaurantId && activeTab === "explore" && (
              <button
                type="button"
                onClick={() => setSelectedRestaurantId(null)}
                className="pr-2 text-xs font-semibold text-leaf hover:underline"
              >
                ← Back to all kitchens
              </button>
            )}
          </div>

          {/* Explore Tab (also shown on desktop if mobile 'orders' was selected) */}
          <div
            className={
              activeTab === "explore"
                ? "block"
                : activeTab === "orders"
                ? "hidden lg:block"
                : "hidden"
            }
          >
            {selectedRestaurantId ? (
              <RestaurantMenuView
                token={token}
                user={user}
                restaurantId={selectedRestaurantId}
                cart={cart}
                busyDishId={busyDishId}
                onBack={() => setSelectedRestaurantId(null)}
                onAskGenie={handleAskGenie}
                onMutateDish={handleMutateDish}
              />
            ) : (
              <RestaurantBrowser
                token={token}
                user={user}
                onAskGenie={handleAskGenie}
                onSelectRestaurant={(id) => setSelectedRestaurantId(id)}
              />
            )}
          </div>

          {/* Ask Genie Chat Tab */}
          <div className={activeTab === "chat" ? "block" : "hidden"}>
            <ChatPanel
              token={token}
              user={user}
              cart={cart}
              busyDishId={busyDishId}
              sessionId={sessionId}
              onSessionId={setSessionId}
              onSessionsChanged={setSessions}
              onCartUpdate={setCart}
              onOrderUpdate={upsertOrder}
              onOpenRestaurant={(rid) => {
                setSelectedRestaurantId(rid);
                setActiveTab("explore");
              }}
              onMutateDish={handleMutateDish}
              onOpenOrderPreview={(preview) => openCheckoutPreview(preview)}
              onGenieActivityChange={(mood, text) => {
                setLiveGenieMood(mood);
                setLiveGenieText(text);
              }}
              externalPrompt={externalPrompt}
              onExternalPromptConsumed={() => setExternalPrompt(null)}
            />
          </div>

          {/* Mobile Orders & Past Chats View */}
          {activeTab === "orders" && (
            <div className="space-y-4 lg:hidden">
              {activeOrder && (
                <OrderTracker
                  order={activeOrder}
                  recentOrders={orders}
                  token={token}
                  onOrderUpdated={upsertOrder}
                  onSelectOrder={setActiveOrder}
                />
              )}

              <HistorySidebar
                token={token}
                sessions={sessions}
                activeSessionId={sessionId}
                orders={orders}
                activeOrderId={activeOrder?.id || null}
                onSessionsLoaded={setSessions}
                onOrdersLoaded={handleOrdersLoaded}
                onSelectSession={(sid) => {
                  setSessionId(sid);
                  setActiveTab("chat");
                }}
                onStartNewChat={() => {
                  setSessionId(null);
                  setActiveTab("chat");
                }}
                onSelectOrder={(ord) => setActiveOrder(ord)}
              />
            </div>
          )}
        </section>

        {/* Right 340px Tiffin Carrier & Active Order Column */}
        <aside className="hidden lg:block">
          <div className="sticky top-[70px] space-y-4">
            <CartSidebar
              cart={cart}
              token={token}
              userDiet={user.diet}
              userBudget={user.budget}
              busyDishId={busyDishId}
              onCartChange={setCart}
              onMutateDish={handleMutateDish}
              onOpenRestaurant={(rid) => {
                setSelectedRestaurantId(rid);
                setActiveTab("explore");
              }}
              onReviewOrder={() => openCheckoutPreview()}
              onErrorNotice={setUiNotice}
            />

            {activeTab !== "orders" && (
              <OrderTracker
                order={activeOrder}
                recentOrders={orders}
                token={token}
                onOrderUpdated={upsertOrder}
                onSelectOrder={setActiveOrder}
              />
            )}
          </div>
        </aside>
      </main>

      <ReplaceCartDialog
        pending={pendingReplace}
        currentRestaurantName={cart.restaurant?.name}
        busy={replacingCart}
        onConfirmReplace={handleConfirmReplaceCart}
        onCancel={() => setPendingReplace(null)}
      />

      <OrderConfirmationModal
        open={confirmModalOpen}
        token={token}
        initialPreview={preloadedPreview}
        onClose={() => {
          setConfirmModalOpen(false);
          setPreloadedPreview(null);
        }}
        onOrderPlaced={handleOrderPlacedFromModal}
      />

      {/* Mobile Tiffin Bottom-Sheet Drawer */}
      {mobileCartOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileCartOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Steel Tiffin Drawer"
            className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl border-t border-ink/15 bg-surface p-4 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-bold uppercase tracking-wide text-ink/60">
                Your steel tiffin
              </span>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                aria-label="Close tiffin drawer"
                className="rounded-lg border border-ink/15 bg-steel p-1.5 text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <CartSidebar
              cart={cart}
              token={token}
              userDiet={user.diet}
              userBudget={user.budget}
              busyDishId={busyDishId}
              onCartChange={setCart}
              onMutateDish={handleMutateDish}
              onOpenRestaurant={(rid) => {
                setMobileCartOpen(false);
                setSelectedRestaurantId(rid);
                setActiveTab("explore");
              }}
              onReviewOrder={() => {
                setMobileCartOpen(false);
                openCheckoutPreview();
              }}
              onErrorNotice={setUiNotice}
            />
          </div>
        </div>
      )}

      {/* Sticky Mobile Tiffin Bar (360px+) */}
      {cart.items.length > 0 && !mobileCartOpen && (
        <div className="fixed inset-x-3 bottom-16 z-30 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="flex w-full items-center justify-between gap-3 rounded-xl bg-header px-3.5 py-2.5 text-left text-white shadow-lg"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold tabular-nums">
                <ShoppingBag className="h-4 w-4 text-marigold" />
                <span>
                  {totalCartItems} item{totalCartItems === 1 ? "" : "s"} · ₹
                  {cart.estimated_total}
                </span>
              </div>
              <div className="truncate text-[11px] text-white/80">
                {cart.subtotal >= FREE_DELIVERY_THRESHOLD
                  ? "Free delivery unlocked"
                  : `Add ₹${
                      FREE_DELIVERY_THRESHOLD - cart.subtotal
                    } for free delivery`}
              </div>
            </div>
            <span className="shrink-0 rounded-lg bg-marigold px-3 py-1.5 text-xs font-bold text-[#17211C]">
              View tiffin
            </span>
          </button>
        </div>
      )}

      {/* Mobile Bottom Tabs: Explore · Genie · Orders */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 gap-1 border-t border-ink/15 bg-surface px-2 py-1.5 lg:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveTab("explore")}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
            activeTab === "explore"
              ? "bg-leaf text-on-leaf"
              : "text-ink/75 hover:bg-steel"
          }`}
        >
          <Compass className="h-4 w-4" />
          <span>Explore</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("chat")}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
            activeTab === "chat"
              ? "bg-leaf text-on-leaf"
              : "text-ink/75 hover:bg-steel"
          }`}
        >
          <Sparkles className="h-4 w-4" />
          <span>Genie</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("orders")}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
            activeTab === "orders"
              ? "bg-leaf text-on-leaf"
              : "text-ink/75 hover:bg-steel"
          }`}
        >
          <Package className="h-4 w-4" />
          <span>
            Orders
            {liveOrderCount > 0 ? ` (${liveOrderCount})` : ""}
          </span>
        </button>
      </nav>
    </div>
  );
}
