"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import {
  ALLERGEN_LABELS,
  DIET_LABELS,
  DietType,
  ToolCallTrace,
} from "@/lib/api";

function isToolTraceError(trace: ToolCallTrace): boolean {
  if (!trace.result) return false;
  return Boolean(trace.result.isError || "error" in trace.result);
}

export function describeToolActivity(
  trace: ToolCallTrace,
  userDiet?: DietType,
  userAllergens: string[] = []
): string {
  const allergenWords = userAllergens
    .map((a) => ALLERGEN_LABELS[a]?.toLowerCase() || a.replaceAll("_", " "))
    .join(" & ");
  const dietWord = userDiet ? DIET_LABELS[userDiet] : "";
  const safetyClause = allergenWords
    ? `blocking ${allergenWords}`
    : dietWord
    ? `filtering for ${dietWord}`
    : "checking safety filters";

  const hasError = isToolTraceError(trace);
  const args = trace.args || {};
  const result = trace.result || {};

  switch (trace.name) {
    case "search_restaurants": {
      const cuisineOrQuery =
        (typeof args.cuisine === "string" && args.cuisine) ||
        (typeof args.query === "string" && args.query) ||
        "open kitchens";
      if (trace.running) {
        return `Searching ${cuisineOrQuery} · ${safetyClause}…`;
      }
      if (hasError) return "Couldn't search kitchens";
      const count = Array.isArray(result.restaurants)
        ? result.restaurants.length
        : 0;
      return `Found ${count} safe kitchen${count === 1 ? "" : "s"} · ${safetyClause}`;
    }
    case "get_menu": {
      if (trace.running) {
        return `Reading menu · ${safetyClause}…`;
      }
      if (hasError) return "Kitchen menu wasn't found";
      const restObj = result.restaurant as { name?: string } | undefined;
      const dishArr = Array.isArray(result.dishes) ? result.dishes : [];
      return `Checked ${dishArr.length} dishes at ${
        restObj?.name || String(args.restaurant_id || "kitchen")
      } · ${safetyClause}`;
    }
    case "add_to_cart": {
      const qty = typeof args.quantity === "number" ? args.quantity : 1;
      if (trace.running) {
        return qty === 0
          ? "Removing item from your tiffin…"
          : "Stacking dish into your tiffin…";
      }
      if (hasError) {
        const code = String(result.error || "");
        if (code === "ALLERGEN_CONFLICT" || code === "DIET_VIOLATION") {
          return "Safety filter blocked an unsafe dish";
        }
        if (code === "DIFFERENT_RESTAURANT_IN_CART") {
          return "Paused before replacing dishes from another kitchen";
        }
        if (code === "RESTAURANT_CLOSED") {
          return "Skipped closed kitchen";
        }
        return "Couldn't update your tiffin";
      }
      const items = Array.isArray(result.items) ? result.items : [];
      return qty === 0
        ? "Removed dish from your tiffin"
        : `Updated your tiffin (${items.length} tier${items.length === 1 ? "" : "s"})`;
    }
    case "view_cart":
      return trace.running
        ? "Checking your tiffin…"
        : "Checked your current tiffin";
    case "preview_order":
      if (trace.running) return "Calculating itemized bill & 5% GST…";
      if (hasError) return "Couldn't prepare order summary";
      return "Prepared itemized bill preview (not ordered yet)";
    case "place_order":
      if (trace.running) return "Sending confirmed order to the kitchen…";
      if (hasError) {
        const code = String(result.error || "");
        if (code === "TURN_GATE_BLOCKED") {
          return "Waiting for your explicit confirmation first";
        }
        if (code === "HIGH_VALUE_CONFIRMATION_REQUIRED") {
          return "Waiting for > ₹2,000 bulk-order confirmation";
        }
        return "Order wasn't placed yet";
      }
      return `Order ${String(result.id || "")} placed!`;
    case "track_order":
      return trace.running
        ? "Checking live kitchen & rider progress…"
        : `Checked status of ${String(args.order_id || "your order")}`;
    case "cancel_order":
      if (trace.running) return "Requesting cancellation…";
      if (hasError) return "Order is already cooking and cannot be cancelled";
      return `Cancelled order ${String(args.order_id || "")}`;
    default:
      return trace.running
        ? `Working on ${trace.name.replaceAll("_", " ")}…`
        : `Completed ${trace.name.replaceAll("_", " ")}`;
  }
}

function summarizeStepDetails(trace: ToolCallTrace): string {
  const args = trace.args || {};
  const parts: string[] = [];
  if (typeof args.city === "string") parts.push(`City: ${args.city}`);
  if (typeof args.cuisine === "string") parts.push(`Cuisine: ${args.cuisine}`);
  if (typeof args.query === "string" && args.query)
    parts.push(`Query: "${args.query}"`);
  if (typeof args.max_total === "number")
    parts.push(`All-in budget ≤ ₹${args.max_total}`);
  if (typeof args.max_price === "number")
    parts.push(`Dish price ≤ ₹${args.max_price}`);
  if (typeof args.max_eta === "number")
    parts.push(`ETA ≤ ${args.max_eta} min`);
  if (typeof args.min_spice_level === "number")
    parts.push(`Spice ≥ ${args.min_spice_level}/5`);
  if (typeof args.max_spice_level === "number")
    parts.push(`Spice ≤ ${args.max_spice_level}/5`);
  if (typeof args.restaurant_id === "string")
    parts.push(`Kitchen: ${args.restaurant_id}`);
  if (typeof args.dish_id === "string") parts.push(`Dish: ${args.dish_id}`);
  if (typeof args.quantity === "number") parts.push(`Qty: ${args.quantity}`);

  if (trace.result && typeof trace.result.message === "string") {
    parts.push(trace.result.message);
  } else if (trace.result && typeof trace.result.empty_reason === "string") {
    parts.push(trace.result.empty_reason);
  }

  return parts.length > 0
    ? parts.join(" · ")
    : `MCP tool: ${trace.name}`;
}

export default function ToolTrace({
  traces,
  showDeveloperJson,
  userDiet,
  userAllergens = [],
}: {
  traces: ToolCallTrace[];
  showDeveloperJson: boolean;
  userDiet?: DietType;
  userAllergens?: string[];
}) {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  if (!traces.length) return null;

  return (
    <div className="mb-2.5 space-y-1">
      {traces.map((t, idx) => {
        const hasError = isToolTraceError(t);
        const friendlyText = describeToolActivity(t, userDiet, userAllergens);
        const isOpen = expandedIdx === idx;

        return (
          <div
            key={`${t.name}-${idx}`}
            className="rounded-lg border border-ink/10 bg-steel/55 text-xs"
          >
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setExpandedIdx(isOpen ? null : idx)}
              className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left font-medium text-ink transition hover:bg-steel"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                {t.running ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-marigold" />
                ) : hasError ? (
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-chilli" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-leaf" />
                )}
                <span className="truncate text-[11px] font-semibold">
                  {friendlyText}
                </span>
              </span>

              <span className="flex shrink-0 items-center gap-1 text-ink/55">
                {showDeveloperJson && <Code2 className="h-3 w-3" />}
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </span>
            </button>

            {isOpen && (
              <div className="border-t border-ink/10 bg-surface px-2.5 py-2 text-[11px] text-ink/75">
                <div>{summarizeStepDetails(t)}</div>
                {showDeveloperJson && (
                  <div className="mt-2 space-y-1 font-mono text-[10px] text-ink">
                    <div className="font-bold text-leaf">
                      Tool: {t.name}
                    </div>
                    <div className="break-all text-ink/70">
                      Args: {JSON.stringify(t.args)}
                    </div>
                    {t.result && (
                      <pre className="max-h-44 overflow-auto whitespace-pre-wrap rounded-md border border-ink/10 bg-steel/50 p-2 text-ink">
                        {JSON.stringify(t.result, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
