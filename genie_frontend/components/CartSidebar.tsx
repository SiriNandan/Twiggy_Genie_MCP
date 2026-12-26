"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Lock,
  Minus,
  Plus,
  Trash2,
} from "lucide-react";
import {
  CartState,
  DIET_LABELS,
  DietType,
  clearCart,
  formatFriendlyError,
  isCartItemDietCompatible,
} from "@/lib/api";
import { VegMark } from "./DietaryIcons";

export const FREE_DELIVERY_THRESHOLD = 500;

export default function CartSidebar({
  cart,
  token,
  userDiet = "veg",
  userBudget,
  busyDishId,
  onCartChange,
  onMutateDish,
  onOpenRestaurant,
  onReviewOrder,
  onErrorNotice,
}: {
  cart: CartState;
  token: string;
  userDiet?: DietType;
  userBudget?: number | null;
  busyDishId?: string | null;
  onCartChange: (c: CartState) => void;
  onMutateDish: (opts: {
    dishId: string;
    dishName: string;
    restaurantName?: string;
    quantity: number;
    setQuantity?: boolean;
  }) => Promise<void>;
  onOpenRestaurant?: (restaurantId: string) => void;
  onReviewOrder: () => void;
  onErrorNotice?: (msg: string) => void;
}) {
  const [clearing, setClearing] = useState(false);

  const totalItemsCount = cart.items.reduce((acc, it) => acc + it.quantity, 0);
  const progressPct = Math.min(
    100,
    Math.round((cart.subtotal / FREE_DELIVERY_THRESHOLD) * 100)
  );
  const amountToFreeDelivery = Math.max(
    0,
    FREE_DELIVERY_THRESHOLD - cart.subtotal
  );
  const freeDeliveryUnlocked = cart.subtotal >= FREE_DELIVERY_THRESHOLD;
  const overBudget =
    userBudget != null &&
    cart.estimated_total > 0 &&
    cart.estimated_total > userBudget;

  const conflictingItems = cart.items.filter(
    (it) => !isCartItemDietCompatible(userDiet, it)
  );

  async function handleClear() {
    setClearing(true);
    try {
      const updated = await clearCart(token);
      onCartChange(updated);
    } catch (err) {
      onErrorNotice?.(formatFriendlyError(err));
    } finally {
      setClearing(false);
    }
  }

  return (
    <section
      aria-label="Your Steel Tiffin Cart"
      className="rounded-2xl border border-ink/12 bg-surface p-4 shadow-sm"
    >
      {/* Header + Not Ordered Yet Status */}
      <div className="flex items-start justify-between gap-2 border-b border-ink/10 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base font-bold text-ink">
              Steel Tiffin
            </h2>
            {cart.items.length > 0 && (
              <span className="rounded-md bg-marigold/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink">
                Not ordered yet
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs tabular-nums text-ink/65">
            {totalItemsCount === 0
              ? "Empty carrier"
              : `${cart.items.length} tier${
                  cart.items.length === 1 ? "" : "s"
                } · ${totalItemsCount} item${totalItemsCount === 1 ? "" : "s"}`}
          </p>
        </div>

        {cart.items.length > 0 && (
          <button
            type="button"
            disabled={clearing}
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-lg border border-ink/15 bg-surface px-2.5 py-1 text-xs font-semibold text-ink/75 transition hover:bg-steel disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {clearing ? "Clearing…" : "Empty"}
          </button>
        )}
      </div>

      {cart.items.length === 0 ? (
        <div className="py-8 text-center">
          {/* Quiet Empty Tiffin Illustration */}
          <div className="mx-auto flex h-14 w-20 flex-col items-center justify-center gap-1">
            <div className="h-2.5 w-8 rounded-t-md border-2 border-b-0 border-ink/35" />
            <div className="h-4 w-14 rounded-sm border border-ink/30 bg-steel" />
            <div className="h-4 w-14 rounded-b-md border border-ink/30 bg-steel/70" />
          </div>
          <p className="mt-2 font-display text-sm font-bold text-ink">
            No tiers stacked yet
          </p>
          <p className="mt-1 text-xs text-ink/65">
            Tap <strong className="text-ink">Add</strong> on any dish or ask
            Genie. Free delivery starts at{" "}
            <strong className="tabular-nums text-ink">₹500</strong>.
          </p>
        </div>
      ) : (
        <div className="mt-3.5 space-y-3.5">
          {/* Restaurant Header Row */}
          {cart.restaurant && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                {onOpenRestaurant ? (
                  <button
                    type="button"
                    onClick={() => onOpenRestaurant(cart.restaurant!.id)}
                    className="truncate font-display text-sm font-bold text-ink hover:text-leaf"
                  >
                    {cart.restaurant.name} →
                  </button>
                ) : (
                  <div className="truncate font-display text-sm font-bold text-ink">
                    {cart.restaurant.name}
                  </div>
                )}
                <div className="text-[11px] text-ink/60">
                  {cart.restaurant.cuisine} · {cart.restaurant.city}
                </div>
              </div>

              {!cart.restaurant.is_open ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-chilli/12 px-2 py-0.5 text-[11px] font-bold text-chilli">
                  <Lock className="h-3 w-3" />
                  Closed
                </span>
              ) : (
                cart.eta_minutes != null && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-leaf/10 px-2 py-0.5 font-bold tabular-nums text-leaf">
                    <Clock className="h-3 w-3" />
                    ~{cart.eta_minutes}m
                  </span>
                )
              )}
            </div>
          )}

          {/* Diet Switch Conflict Warning */}
          {conflictingItems.length > 0 && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-chilli/40 bg-chilli/10 p-2.5 text-xs text-ink"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-chilli" />
              <span>
                <strong className="text-chilli">
                  Doesn&apos;t match {DIET_LABELS[userDiet]}:
                </strong>{" "}
                remove{" "}
                {conflictingItems.map((i) => i.name).join(", ")} or switch your
                diet back before ordering.
              </span>
            </div>
          )}

          {/* Stacked Steel Tiffin Carrier (One Tier Per Dish) */}
          <div className="relative px-2 pt-3">
            {/* Top Steel Handle Arch */}
            <div
              aria-hidden="true"
              className="mx-auto h-3 w-16 rounded-t-lg border-2 border-b-0 border-ink/35 bg-steel/40"
            />
            {/* Side Latch Bars */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-4 left-0.5 w-1 rounded-full bg-ink/25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-4 right-0.5 w-1 rounded-full bg-ink/25"
            />

            <div className="overflow-hidden rounded-xl border-2 border-ink/25 shadow-sm">
              {cart.items.map((item, idx) => {
                const isBusy = busyDishId === item.dish_id;
                const dietConflict = !isCartItemDietCompatible(userDiet, item);
                return (
                  <div
                    key={item.dish_id}
                    className={`tiffin-metal motion-safe:animate-tiffin-tier-in flex items-center justify-between gap-2.5 px-3 py-2.5 text-xs ${
                      idx > 0 ? "border-t-2 border-ink/20" : ""
                    } ${dietConflict ? "ring-1 ring-inset ring-chilli/50" : ""}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-ink/10 px-1 py-0.2 font-mono text-[10px] font-bold tabular-nums text-ink/70">
                          T{idx + 1}
                        </span>
                        <VegMark
                          vegType={item.veg_type}
                          jainFriendly={item.jain_friendly}
                        />
                        <span className="truncate font-semibold text-ink">
                          {item.name}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 pl-6 text-[11px] tabular-nums text-ink/70">
                        <span>
                          ₹{item.unit_price} × {item.quantity} ={" "}
                          <strong className="text-ink">₹{item.line_total}</strong>
                        </span>
                        {dietConflict && (
                          <span className="font-bold text-chilli">
                            · Not {DIET_LABELS[userDiet]}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-leaf/50 bg-surface px-1 py-0.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        aria-label={`Decrease quantity of ${item.name}`}
                        onClick={() =>
                          onMutateDish({
                            dishId: item.dish_id,
                            dishName: item.name,
                            restaurantName: cart.restaurant?.name,
                            quantity: item.quantity - 1,
                            setQuantity: true,
                          })
                        }
                        className="rounded p-1 text-leaf hover:bg-steel disabled:opacity-40"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-4 text-center font-bold tabular-nums text-ink">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        aria-label={`Increase quantity of ${item.name}`}
                        onClick={() =>
                          onMutateDish({
                            dishId: item.dish_id,
                            dishName: item.name,
                            restaurantName: cart.restaurant?.name,
                            quantity: item.quantity + 1,
                            setQuantity: true,
                          })
                        }
                        className="rounded p-1 text-leaf hover:bg-steel disabled:opacity-40"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Marigold Free-Delivery Progress Bar */}
          <div className="rounded-lg border border-ink/10 bg-steel/55 px-3 py-2">
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold">
              {freeDeliveryUnlocked ? (
                <span className="text-leaf">
                  Free delivery unlocked (saved ₹29)
                </span>
              ) : (
                <span className="text-ink/80">
                  Add{" "}
                  <strong className="tabular-nums text-ink">
                    ₹{amountToFreeDelivery}
                  </strong>{" "}
                  for free delivery
                </span>
              )}
              <span className="tabular-nums text-ink/60">
                ₹{Math.min(cart.subtotal, FREE_DELIVERY_THRESHOLD)} / ₹
                {FREE_DELIVERY_THRESHOLD}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Free delivery progress"
              aria-valuenow={Math.min(cart.subtotal, FREE_DELIVERY_THRESHOLD)}
              aria-valuemin={0}
              aria-valuemax={FREE_DELIVERY_THRESHOLD}
              className="h-1.5 w-full overflow-hidden rounded-full bg-surface"
            >
              <div
                style={{ width: `${progressPct}%` }}
                className={`h-full rounded-full transition-all duration-200 ${
                  freeDeliveryUnlocked ? "bg-leaf" : "bg-marigold"
                }`}
              />
            </div>
          </div>

          {/* Itemized Bill */}
          <div className="space-y-1 border-t border-ink/10 pt-3 text-xs">
            <div className="flex justify-between text-ink/70">
              <span>Item subtotal</span>
              <span className="font-semibold tabular-nums text-ink">
                ₹{cart.subtotal}
              </span>
            </div>
            <div className="flex justify-between text-ink/70">
              <span>Delivery fee</span>
              <span className="font-semibold tabular-nums text-ink">
                {cart.delivery_fee === 0 ? (
                  <span className="text-leaf">FREE</span>
                ) : (
                  `₹${cart.delivery_fee}`
                )}
              </span>
            </div>
            <div className="flex justify-between text-ink/70">
              <span>GST (5%)</span>
              <span className="font-semibold tabular-nums text-ink">
                ₹{cart.taxes}
              </span>
            </div>
            <div className="flex justify-between border-t border-ink/10 pt-2 text-sm font-bold text-ink">
              <span>To pay</span>
              <span className="tabular-nums">₹{cart.estimated_total}</span>
            </div>

            {overBudget && (
              <p className="pt-1 text-[11px] font-semibold tabular-nums text-ink/75">
                Above your ₹{userBudget} soft meal budget (still allowed if
                confirmed).
              </p>
            )}
            {cart.estimated_total > 2000 && (
              <p className="pt-0.5 text-[11px] font-semibold text-ink/75">
                Orders above ₹2,000 require one extra confirmation tick at
                checkout.
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={
              Boolean(cart.restaurant && !cart.restaurant.is_open) ||
              conflictingItems.length > 0
            }
            onClick={onReviewOrder}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-leaf px-4 py-2.5 text-xs font-bold text-on-leaf transition active:scale-[0.99] hover:opacity-95 disabled:opacity-45 sm:text-sm"
          >
            <span>Review &amp; confirm bill</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </section>
  );
}
