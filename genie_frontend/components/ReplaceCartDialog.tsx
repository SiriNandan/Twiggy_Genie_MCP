"use client";

import React, { useEffect } from "react";
import { ArrowLeftRight, X } from "lucide-react";

export interface PendingReplaceCartAction {
  dishId: string;
  dishName: string;
  newRestaurantName?: string;
  quantity: number;
  setQuantity?: boolean;
}

export default function ReplaceCartDialog({
  pending,
  currentRestaurantName,
  busy,
  onConfirmReplace,
  onCancel,
}: {
  pending: PendingReplaceCartAction | null;
  currentRestaurantName?: string | null;
  busy: boolean;
  onConfirmReplace: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!pending) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, busy, onCancel]);

  if (!pending) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="replace-cart-title"
        className="w-full max-w-md rounded-t-2xl border border-ink/15 bg-surface p-5 shadow-xl sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-marigold/20 text-ink">
            <ArrowLeftRight className="h-4 w-4" />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close dialog"
            className="rounded-lg border border-ink/15 bg-steel p-1.5 text-ink hover:opacity-80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2
          id="replace-cart-title"
          className="mt-3 font-display text-lg font-bold text-ink"
        >
          Start a fresh tiffin?
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink/75">
          Your tiffin currently holds dishes from{" "}
          <strong className="text-ink">
            {currentRestaurantName || "another kitchen"}
          </strong>
          . Replace it with{" "}
          <strong className="text-ink">{pending.dishName}</strong>
          {pending.newRestaurantName ? (
            <>
              {" "}
              from <strong className="text-ink">{pending.newRestaurantName}</strong>
            </>
          ) : null}
          ?
        </p>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-ink/20 bg-surface px-4 py-2.5 text-xs font-semibold text-ink transition hover:bg-steel disabled:opacity-50"
          >
            Keep Current
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirmReplace}
            className="rounded-lg bg-leaf px-4 py-2.5 text-xs font-semibold text-on-leaf transition hover:opacity-95 disabled:opacity-50"
          >
            {busy ? "Replacing…" : "Replace Tiffin"}
          </button>
        </div>
      </div>
    </div>
  );
}
