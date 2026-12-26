"use client";

import React from "react";

export type GenieMood =
  | "idle"
  | "searching"
  | "guardrail"
  | "cart"
  | "preview"
  | "delivering";

const MOOD_META: Record<GenieMood, { badge: string; ariaText: string }> = {
  idle: {
    badge: "Tiffin counter open",
    ariaText: "Twiggy Genie is ready for your order",
  },
  searching: {
    badge: "Checking kitchens…",
    ariaText: "Twiggy Genie is searching nearby kitchens",
  },
  guardrail: {
    badge: "Dietary shield active",
    ariaText: "Twiggy Genie is verifying diet and allergen filters",
  },
  cart: {
    badge: "Stacking tiffin…",
    ariaText: "Twiggy Genie is stacking your tiffin",
  },
  preview: {
    badge: "Bill ready",
    ariaText: "Twiggy Genie prepared your bill and awaits confirmation",
  },
  delivering: {
    badge: "Order on the move",
    ariaText: "Your tiffin order is on the way",
  },
};

/**
 * Clean brushed-steel 3-tier Bengaluru tiffin emblem (quiet, zero idle float).
 */
export default function TiffinGenie({
  mood = "idle",
  size = "md",
  statusText,
  showCaption = false,
  onHeader = false,
}: {
  mood?: GenieMood;
  size?: "sm" | "md" | "lg";
  statusText?: string;
  showCaption?: boolean;
  onHeader?: boolean;
}) {
  const meta = MOOD_META[mood];
  const dims =
    size === "sm" ? "h-9 w-9" : size === "lg" ? "h-14 w-14" : "h-11 w-11";

  return (
    <div className="inline-flex items-center gap-2.5">
      <div
        role="img"
        aria-label={statusText || meta.ariaText}
        className={`relative flex shrink-0 items-center justify-center rounded-xl border ${
          onHeader
            ? "border-white/25 bg-white/12 text-white"
            : "border-ink/15 bg-surface text-ink"
        } ${dims}`}
      >
        <svg
          viewBox="0 0 48 48"
          className="h-full w-full p-1.5"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M18 11V8.5C18 7.4 18.9 6.5 20 6.5H28C29.1 6.5 30 7.4 30 8.5V11"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <rect
            x="12"
            y="11"
            width="24"
            height="8.5"
            rx="2.5"
            fill={onHeader ? "rgba(255,255,255,0.9)" : "#E7ECEA"}
            stroke={onHeader ? "#14532D" : "#17211C"}
            strokeWidth="2"
          />
          <rect
            x="12"
            y="21"
            width="24"
            height="8.5"
            rx="2.5"
            fill={onHeader ? "rgba(255,255,255,0.9)" : "#E7ECEA"}
            stroke={onHeader ? "#14532D" : "#17211C"}
            strokeWidth="2"
          />
          <rect
            x="12"
            y="31"
            width="24"
            height="9.5"
            rx="2.5"
            fill={mood === "preview" || mood === "delivering" ? "#F5A300" : onHeader ? "rgba(255,255,255,0.95)" : "#FFFFFF"}
            stroke={onHeader ? "#14532D" : "#17211C"}
            strokeWidth="2"
          />
          <path
            d="M9.5 14V37M38.5 14V37"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {showCaption && (
        <div className="min-w-0">
          <div className="text-xs font-bold text-ink">
            {statusText || meta.badge}
          </div>
        </div>
      )}
    </div>
  );
}
