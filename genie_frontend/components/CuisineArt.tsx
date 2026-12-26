"use client";

import React, { useState } from "react";

const CUISINE_TAGLINES: Record<string, string> = {
  Biryani: "Slow-sealed saffron handi",
  "South Indian": "Stone-ground batter & banana leaf",
  "North Indian": "Charred tandoor & copper handi",
  "Street Food": "Tangy chaat & tawa bites",
  Chinese: "High-flame wok & garlic-chilli",
  Healthy: "Sprouted grains & fresh greens",
  Desserts: "Cardamom syrup & kulfi",
  Seafood: "Coastal masala & fresh catch",
};

export function formatPriceBand(band: number): string {
  const count = Math.max(1, Math.min(4, Math.round(band || 2)));
  return "₹".repeat(count);
}

export function getCuisineTagline(cuisine: string): string {
  return CUISINE_TAGLINES[cuisine] || "Freshly cooked in your city";
}

export function getFoodImageSrc(cuisine?: string, dishName?: string): string {
  const d = (dishName || "").toLowerCase();
  if (
    d.includes("gulab") ||
    d.includes("rasmalai") ||
    d.includes("kulfi") ||
    d.includes("halwa") ||
    d.includes("custard") ||
    d.includes("chikki") ||
    d.includes("jalebi") ||
    d.includes("payasam")
  ) {
    return "/food/desserts.svg";
  }
  if (
    d.includes("dosa") ||
    d.includes("idli") ||
    d.includes("uttapam") ||
    d.includes("vada ") ||
    d.includes("upma") ||
    d.includes("pongal") ||
    d.includes("lemon rice")
  ) {
    return "/food/south-indian.svg";
  }
  if (d.includes("biryani") || d.includes("pulao")) {
    return "/food/biryani.svg";
  }
  if (
    d.includes("noodle") ||
    d.includes("manchurian") ||
    d.includes("fried rice") ||
    d.includes("momos") ||
    d.includes("schezwan") ||
    d.includes("hakka")
  ) {
    return "/food/chinese.svg";
  }
  if (
    d.includes("pani puri") ||
    d.includes("bhel") ||
    d.includes("dabeli") ||
    d.includes("vada pav") ||
    d.includes("pav bhaji") ||
    d.includes("samosa") ||
    d.includes("kathi roll") ||
    d.includes("chaat")
  ) {
    return "/food/street-food.svg";
  }
  if (
    d.includes("prawn") ||
    d.includes("fish") ||
    d.includes("crab") ||
    d.includes("pomfret")
  ) {
    return "/food/seafood.svg";
  }
  if (
    d.includes("salad") ||
    d.includes("millet") ||
    d.includes("quinoa") ||
    d.includes("sprout") ||
    d.includes("bowl")
  ) {
    return "/food/healthy.svg";
  }
  if (
    d.includes("paneer") ||
    d.includes("dal ") ||
    d.includes("naan") ||
    d.includes("roti") ||
    d.includes("rogan") ||
    d.includes("butter chicken") ||
    d.includes("tikka") ||
    d.includes("kulcha")
  ) {
    return "/food/north-indian.svg";
  }

  switch ((cuisine || "").trim()) {
    case "South Indian":
      return "/food/south-indian.svg";
    case "Biryani":
      return "/food/biryani.svg";
    case "North Indian":
      return "/food/north-indian.svg";
    case "Street Food":
      return "/food/street-food.svg";
    case "Chinese":
      return "/food/chinese.svg";
    case "Healthy":
      return "/food/healthy.svg";
    case "Desserts":
      return "/food/desserts.svg";
    case "Seafood":
      return "/food/seafood.svg";
    default:
      return "/food/fallback.svg";
  }
}

export function FoodImage({
  cuisine,
  dishName,
  alt,
  className = "h-24 w-28",
  closed = false,
}: {
  cuisine?: string;
  dishName?: string;
  alt: string;
  className?: string;
  closed?: boolean;
}) {
  const [fallback, setFallback] = useState(false);
  const src = fallback ? "/food/fallback.svg" : getFoodImageSrc(cuisine, dishName);

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-2xl border border-ink/10 bg-steel ${className}`}
    >
      {/* Fixed-ratio img prevents Cumulative Layout Shift (CLS) */}
      <img
        src={src}
        alt={alt}
        width={160}
        height={120}
        loading="lazy"
        decoding="async"
        onError={() => {
          if (!fallback) setFallback(true);
        }}
        className={`h-full w-full object-cover ${
          closed ? "grayscale opacity-65" : ""
        }`}
      />
      {closed && (
        <span className="absolute inset-x-1.5 bottom-1.5 rounded-md bg-ink/85 px-1.5 py-0.5 text-center text-[10px] font-bold uppercase tracking-wide text-surface">
          Closed
        </span>
      )}
    </div>
  );
}

export default function CuisineArt({
  cuisine,
  priceBand,
  isOpen = true,
  compact = false,
}: {
  cuisine: string;
  priceBand?: number;
  isOpen?: boolean;
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <FoodImage
        cuisine={cuisine}
        alt={`${cuisine} illustration`}
        closed={!isOpen}
        className={compact ? "h-14 w-18" : "h-20 w-24"}
      />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
          <span className="truncate">{cuisine}</span>
          {priceBand != null && (
            <span className="tabular-nums text-ink/65">
              · {formatPriceBand(priceBand)}
            </span>
          )}
        </div>
        <p className="truncate text-[11px] text-ink/65">
          {getCuisineTagline(cuisine)}
        </p>
      </div>
    </div>
  );
}
