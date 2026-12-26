"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  ApiError,
  OrderPreview,
  OrderState,
  formatFriendlyError,
  placeOrderApi,
  previewOrderApi,
} from "@/lib/api";
import { VegMark } from "./DietaryIcons";

export default function OrderConfirmationModal({
  open,
  token,
  initialPreview,
  onClose,
  onOrderPlaced,
}: {
  open: boolean;
  token: string;
  initialPreview: OrderPreview | null;
  onClose: () => void;
  onOrderPlaced: (order: OrderState) => Promise<void> | void;
}) {
  const [preview, setPreview] = useState<OrderPreview | null>(initialPreview);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  async function loadFreshPreview() {
    setLoadingPreview(true);
    setError(null);
    setHighValueChecked(false);
    try {
      const fresh = await previewOrderApi(token);
      setPreview(fresh);
    } catch (err) {
      setError(formatFriendlyError(err));
    } finally {
      setLoadingPreview(false);
    }
  }

  useEffect(() => {
    if (!open) {
      setPreview(null);
      setError(null);
      setHighValueChecked(false);
      return;
    }
    if (initialPreview) {
      setPreview(initialPreview);
      setError(null);
      setHighValueChecked(false);
    } else {
      loadFreshPreview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPreview]);

  useEffect(() => {
    if (!open || !preview?.expires_at) {
      setSecondsLeft(null);
      return;
    }
    const updateClock = () => {
      const diffSec = Math.max(
        0,
        Math.floor((new Date(preview.expires_at).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diffSec);
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, [open, preview?.expires_at]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !placing) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, placing, onClose]);

  if (!open) return null;

  const needsHighValueConfirm = Boolean(
    preview &&
      (preview.requires_high_value_confirm || preview.total_amount > 2000)
  );
  const isExpired = secondsLeft !== null && secondsLeft <= 0;

  async function handleConfirmPlaceOrder() {
    if (!preview || placing || isExpired) return;
    if (needsHighValueConfirm && !highValueChecked) {
      setError(
        "Please tick the high-value confirmation box for orders above ₹2,000."
      );
      return;
    }

    setPlacing(true);
    setError(null);
    try {
      const placed = await placeOrderApi(token, {
        confirmation_id: preview.confirmation_id,
        high_value_confirmed: needsHighValueConfirm ? highValueChecked : false,
      });
      await onOrderPlaced(placed);
    } catch (err) {
      if (err instanceof ApiError && err.code === "CONFIRMATION_EXPIRED") {
        setSecondsLeft(0);
        setError("Bill expired. Get a new one.");
      } else if (
        err instanceof ApiError &&
        (err.code === "CONFIRMATION_INVALIDATED" ||
          err.code === "CONFIRMATION_ALREADY_USED")
      ) {
        setError(formatFriendlyError(err));
        try {
          const refreshed = await previewOrderApi(token);
          setPreview(refreshed);
          setHighValueChecked(false);
        } catch {
          // Keep message visible
        }
      } else {
        setError(formatFriendlyError(err));
      }
    } finally {
      setPlacing(false);
    }
  }

  const formattedTimer =
    secondsLeft != null
      ? `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(
          secondsLeft % 60
        ).padStart(2, "0")}`
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !placing) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-order-title"
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-ink/15 bg-surface p-5 shadow-2xl sm:rounded-2xl sm:p-6"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-ink/10 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="confirm-order-title"
                className="font-display text-lg font-bold text-ink sm:text-xl"
              >
                Confirm your tiffin order
              </h2>
              <span className="rounded-md bg-marigold/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink">
                Not ordered yet
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink/65">
              Nothing is charged until you press Confirm below.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {formattedTimer && (
              <span
                title="Confirmation ID expiry countdown"
                className={`rounded-md px-2 py-1 text-xs font-bold tabular-nums ${
                  isExpired
                    ? "bg-chilli/12 text-chilli"
                    : "bg-steel text-ink/80"
                }`}
              >
                {isExpired ? "Expired" : formattedTimer}
              </span>
            )}
            <button
              type="button"
              disabled={placing}
              onClick={onClose}
              aria-label="Close checkout dialog"
              className="rounded-lg border border-ink/15 bg-steel p-1.5 text-ink hover:opacity-80"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Expired Confirmation Banner */}
        {isExpired && (
          <div
            role="alert"
            className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-chilli/35 bg-chilli/10 p-3 text-xs font-semibold text-ink"
          >
            <span>Bill expired. Get a new one.</span>
            <button
              type="button"
              onClick={loadFreshPreview}
              className="shrink-0 rounded-lg bg-leaf px-3 py-1.5 text-xs font-semibold text-on-leaf"
            >
              Get a new one
            </button>
          </div>
        )}

        {error && !isExpired && (
          <div
            role="alert"
            className="mt-4 flex items-start justify-between gap-2.5 rounded-lg border border-chilli/35 bg-chilli/10 p-3 text-xs font-semibold text-ink"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-chilli" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadFreshPreview}
              className="shrink-0 rounded-md border border-ink/15 bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink"
            >
              Refresh bill
            </button>
          </div>
        )}

        {loadingPreview ? (
          <div className="py-12 text-center">
            <RefreshCw className="mx-auto h-5 w-5 animate-spin text-leaf" />
            <p className="mt-2 text-xs font-semibold text-ink/75">
              Verifying guardrails &amp; preparing fresh bill…
            </p>
          </div>
        ) : preview ? (
          <div className="mt-4 space-y-4">
            {/* Kitchen & Pinned Profile Address */}
            <div className="rounded-xl border border-ink/10 bg-steel/50 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-ink">
                  {preview.restaurant?.name || "Selected Kitchen"}
                </span>
                {preview.eta_minutes != null && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-leaf/10 px-2 py-0.5 font-bold tabular-nums text-leaf">
                    <Clock className="h-3 w-3" />
                    ~{preview.eta_minutes} min
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-start gap-1.5 text-ink/75">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-leaf" />
                <span>
                  Delivering to profile address:{" "}
                  <strong className="text-ink">
                    {preview.delivery_address}
                  </strong>
                </span>
              </div>
            </div>

            {/* Itemized Dishes */}
            <div className="rounded-xl border border-ink/10 bg-surface p-3.5">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-ink/60">
                <span>Tiffin items</span>
                <span className="inline-flex items-center gap-1 text-leaf">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Diet &amp; allergen verified
                </span>
              </div>
              <div className="divide-y divide-ink/10">
                {preview.items.map((it) => (
                  <div
                    key={it.dish_id}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <VegMark
                        vegType={it.veg_type}
                        jainFriendly={it.jain_friendly}
                      />
                      <span className="truncate font-semibold text-ink">
                        {it.name}
                      </span>
                      <span className="shrink-0 rounded bg-steel px-1.5 py-0.5 font-bold tabular-nums text-ink/75">
                        ×{it.quantity}
                      </span>
                    </div>
                    <span className="shrink-0 font-bold tabular-nums text-ink">
                      ₹{it.line_total}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Bill Breakdown */}
            <div className="space-y-1.5 rounded-xl border border-ink/10 bg-steel/40 p-3.5 text-xs">
              <div className="flex justify-between text-ink/75">
                <span>Item subtotal</span>
                <span className="font-semibold tabular-nums text-ink">
                  ₹{preview.subtotal}
                </span>
              </div>
              <div className="flex justify-between text-ink/75">
                <span>Delivery fee</span>
                <span className="font-semibold tabular-nums text-ink">
                  {preview.delivery_fee === 0 ? (
                    <span className="text-leaf">FREE</span>
                  ) : (
                    `₹${preview.delivery_fee}`
                  )}
                </span>
              </div>
              <div className="flex justify-between text-ink/75">
                <span>GST (5%)</span>
                <span className="font-semibold tabular-nums text-ink">
                  ₹{preview.taxes}
                </span>
              </div>
              <div className="flex justify-between border-t border-ink/10 pt-2 text-sm font-bold text-ink">
                <span>Total payable</span>
                <span className="tabular-nums">₹{preview.total_amount}</span>
              </div>
            </div>

            {/* Extra Tick Above ₹2,000 */}
            {needsHighValueConfirm && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-marigold bg-marigold/15 p-3 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={highValueChecked}
                  onChange={(e) => setHighValueChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[#14532D]"
                />
                <span>
                  <strong className="inline-flex items-center gap-1 font-bold">
                    <AlertTriangle className="h-3.5 w-3.5 text-ink" />
                    High-value order above ₹2,000:
                  </strong>{" "}
                  I confirm placing this ₹{preview.total_amount} bulk order.
                </span>
              </label>
            )}

            {/* Single-Submit Footer */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={placing}
                onClick={onClose}
                className="rounded-lg border border-ink/15 bg-surface px-4 py-2.5 text-xs font-semibold text-ink transition hover:bg-steel disabled:opacity-50"
              >
                Edit tiffin
              </button>
              <button
                type="button"
                disabled={
                  placing ||
                  isExpired ||
                  (needsHighValueConfirm && !highValueChecked)
                }
                onClick={handleConfirmPlaceOrder}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-leaf px-4 py-2.5 text-xs font-bold text-on-leaf transition active:scale-[0.99] hover:opacity-95 disabled:opacity-45"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {placing
                    ? "Placing order…"
                    : `Confirm · ₹${preview.total_amount}`}
                </span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
