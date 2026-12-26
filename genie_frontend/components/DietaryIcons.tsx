"use client";

import React from "react";
import { Flame } from "lucide-react";

/**
 * Indian FSSAI food safety marks:
 * - Pure Veg: Leaf green square + dot
 * - Egg: Marigold square + dot
 * - Non-Veg: Chilli red square + triangle (chilli reserved strictly for non-veg & spice)
 */
export function VegMark({
  vegType,
  jainFriendly,
  showLabel = false,
}: {
  vegType: string;
  jainFriendly?: boolean;
  showLabel?: boolean;
}) {
  const norm = (vegType || "veg").toLowerCase();

  if (norm === "veg") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-label={jainFriendly ? "Vegetarian, Jain-friendly" : "Pure Vegetarian"}
          title={jainFriendly ? "Vegetarian · Jain-friendly" : "Pure Vegetarian"}
          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] border-leaf bg-surface"
        >
          <span className="h-2 w-2 rounded-full bg-leaf" />
        </span>
        {showLabel && (
          <span className="text-xs font-semibold text-leaf">Veg</span>
        )}
        {jainFriendly && (
          <span className="inline-flex items-center rounded-md border border-leaf/30 bg-leaf/10 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-leaf">
            Jain
          </span>
        )}
      </span>
    );
  }

  if (norm === "egg" || norm === "eggetarian") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-label="Contains Egg"
          title="Contains Egg"
          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] border-marigold bg-surface"
        >
          <span className="h-2 w-2 rounded-full bg-marigold" />
        </span>
        {showLabel && (
          <span className="text-xs font-semibold text-ink/80">Egg</span>
        )}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-label="Non-Vegetarian"
        title="Non-Vegetarian"
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] border-chilli bg-surface"
      >
        <svg
          viewBox="0 0 10 10"
          className="h-2.5 w-2.5 fill-chilli"
          aria-hidden="true"
        >
          <polygon points="5,1.5 9,8.5 1,8.5" />
        </svg>
      </span>
      {showLabel && (
        <span className="text-xs font-semibold text-chilli">Non-Veg</span>
      )}
    </span>
  );
}

export function SpiceMeter({ level }: { level: number }) {
  const clamped = Math.max(0, Math.min(5, Math.round(level || 0)));
  if (clamped === 0) {
    return (
      <span className="text-[11px] font-medium text-ink/60" title="Mild / No spice">
        Mild
      </span>
    );
  }
  const label =
    clamped <= 2
      ? "Mild"
      : clamped === 3
      ? "Medium"
      : clamped === 4
      ? "Spicy"
      : "Extra Hot";
  return (
    <span
      className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-chilli"
      aria-label={`Spice level ${clamped} of 5 (${label})`}
      title={`Spice ${clamped}/5 · ${label}`}
    >
      {Array.from({ length: Math.min(clamped, 3) }).map((_, i) => (
        <Flame key={i} className="h-3 w-3 fill-chilli/85 text-chilli" />
      ))}
      <span className="ml-0.5 tabular-nums text-ink/70">{clamped}/5</span>
    </span>
  );
}
