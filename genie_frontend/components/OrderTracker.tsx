"use client";

import { useEffect, useState } from "react";
import { Bike, CheckCircle2, XOctagon } from "lucide-react";
import { API_BASE, OrderState, cancelOrderApi } from "@/lib/api";

const STAGES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export default function OrderTracker({
  order,
  token,
  onOrderUpdated,
}: {
  order: OrderState | null;
  token: string;
  onOrderUpdated: (o: OrderState) => void;
}) {
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!order || order.status === "DELIVERED" || order.status === "CANCELLED") {
      return;
    }

    const url = `${API_BASE}/api/orders/${order.id}/events?token=${encodeURIComponent(
      token
    )}`;
    const es = new EventSource(url);

    es.addEventListener("order_status", (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as OrderState;
        onOrderUpdated(updated);
        if (updated.status === "DELIVERED" || updated.status === "CANCELLED") {
          es.close();
        }
      } catch {
        // ignore parse errors
      }
    });

    return () => {
      es.close();
    };
  }, [order?.id, order?.status, token, onOrderUpdated]);

  if (!order) return null;

  const activeIdx = STAGES.indexOf(order.status);

  async function handleCancel() {
    if (!order) return;
    setCancelling(true);
    try {
      const updated = await cancelOrderApi(token, order.id);
      onOrderUpdated(updated);
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bike className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-semibold text-white">
            Live Order · {order.id}
          </h3>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
            order.status === "CANCELLED"
              ? "bg-rose-500/20 text-rose-300"
              : order.status === "DELIVERED"
              ? "bg-emerald-500/20 text-emerald-300"
              : "bg-amber-500/20 text-amber-300"
          }`}
        >
          {order.status.replaceAll("_", " ")}
        </span>
      </div>

      <p className="mb-3 text-xs text-slate-400">
        {order.restaurant.name || order.restaurant.id} · Rs.{" "}
        {order.total_amount} · Delivering to {order.delivery_address}
      </p>

      {order.status !== "CANCELLED" && (
        <div className="mb-3 space-y-1.5">
          {STAGES.map((stage, idx) => {
            const done = idx <= activeIdx;
            return (
              <div key={stage} className="flex items-center gap-2 text-xs">
                <CheckCircle2
                  className={`h-3.5 w-3.5 ${
                    done ? "text-emerald-400" : "text-slate-700"
                  }`}
                />
                <span className={done ? "text-slate-100" : "text-slate-500"}>
                  {stage.replaceAll("_", " ")}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {order.can_cancel && (
        <button
          disabled={cancelling}
          onClick={handleCancel}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
        >
          <XOctagon className="h-3.5 w-3.5" />
          {cancelling ? "Cancelling..." : "Cancel Order"}
        </button>
      )}
    </div>
  );
}
