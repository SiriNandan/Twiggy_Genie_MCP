"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Clock,
  MessageSquare,
  MessageSquarePlus,
  Package,
  RefreshCw,
} from "lucide-react";
import {
  ChatSessionSummary,
  OrderState,
  fetchChatSessions,
  fetchOrders,
  formatFriendlyError,
} from "@/lib/api";

function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function statusBadgeStyle(status: string): string {
  switch (status) {
    case "DELIVERED":
      return "bg-leaf/12 text-leaf";
    case "CANCELLED":
      return "bg-chilli/12 text-chilli";
    default:
      return "bg-marigold/20 text-ink";
  }
}

export default function HistorySidebar({
  token,
  sessions,
  activeSessionId,
  orders,
  activeOrderId,
  onSessionsLoaded,
  onOrdersLoaded,
  onSelectSession,
  onStartNewChat,
  onSelectOrder,
}: {
  token: string;
  sessions: ChatSessionSummary[];
  activeSessionId: string | null;
  orders: OrderState[];
  activeOrderId: string | null;
  onSessionsLoaded: (list: ChatSessionSummary[]) => void;
  onOrdersLoaded: (list: OrderState[]) => void;
  onSelectSession: (sessionId: string) => void;
  onStartNewChat: () => void;
  onSelectOrder: (order: OrderState) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSessionsLoadedRef = React.useRef(onSessionsLoaded);
  const onOrdersLoadedRef = React.useRef(onOrdersLoaded);
  useEffect(() => {
    onSessionsLoadedRef.current = onSessionsLoaded;
    onOrdersLoadedRef.current = onOrdersLoaded;
  }, [onSessionsLoaded, onOrdersLoaded]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sessRes, ordRes] = await Promise.all([
        fetchChatSessions(token),
        fetchOrders(token),
      ]);
      onSessionsLoadedRef.current(sessRes.sessions || []);
      onOrdersLoadedRef.current(ordRes.orders || []);
    } catch (err) {
      setError(formatFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  return (
    <nav
      aria-label="Past chats and order history"
      className="space-y-4 rounded-2xl border border-ink/12 bg-surface p-3.5 shadow-sm"
    >
      {/* Header + Refresh */}
      <div className="flex items-center justify-between border-b border-ink/10 pb-2.5">
        <span className="font-display text-sm font-bold text-ink">
          History &amp; Orders
        </span>
        <button
          type="button"
          onClick={refreshAll}
          disabled={loading}
          aria-label="Refresh history and orders"
          title="Refresh history"
          className="rounded-lg border border-ink/12 bg-steel/60 p-1.5 text-ink/70 transition hover:text-ink disabled:opacity-45"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border border-chilli/35 bg-chilli/10 p-2.5 text-xs text-ink"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-chilli" />
            <span className="line-clamp-2">{error}</span>
          </span>
          <button
            type="button"
            onClick={refreshAll}
            className="shrink-0 rounded-md bg-leaf px-2 py-1 text-[11px] font-semibold text-on-leaf"
          >
            Retry
          </button>
        </div>
      )}

      {/* Past Chats Section */}
      <section aria-labelledby="rail-chats-heading" className="space-y-2">
        <div className="flex items-center justify-between">
          <h2
            id="rail-chats-heading"
            className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-ink/60"
          >
            <MessageSquare className="h-3.5 w-3.5 text-leaf" />
            <span>Past chats</span>
            <span className="tabular-nums text-ink/45">({sessions.length})</span>
          </h2>
          <button
            type="button"
            onClick={onStartNewChat}
            className="inline-flex items-center gap-1 rounded-md bg-leaf/10 px-2 py-0.5 text-[11px] font-semibold text-leaf transition hover:bg-leaf hover:text-on-leaf"
          >
            <MessageSquarePlus className="h-3 w-3" />
            New
          </button>
        </div>

        {loading && sessions.length === 0 ? (
          <div className="space-y-1.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-9 rounded-lg bg-steel motion-safe:animate-pulse"
              />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <p className="rounded-lg bg-steel/45 px-2.5 py-3 text-xs text-ink/60">
            No conversations yet. Ask Genie for a recommendation to start one.
          </p>
        ) : (
          <div className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
            {sessions.map((s) => {
              const active = s.id === activeSessionId;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelectSession(s.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                    active
                      ? "border-leaf bg-leaf/10 font-semibold text-ink"
                      : "border-transparent bg-steel/40 text-ink/80 hover:border-ink/15 hover:bg-steel"
                  }`}
                >
                  <span className="truncate">{s.title || "Untitled chat"}</span>
                  <span className="shrink-0 text-[10px] tabular-nums text-ink/50">
                    {formatShortTime(s.updated_at)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Orders Section */}
      <section
        aria-labelledby="rail-orders-heading"
        className="space-y-2 border-t border-ink/10 pt-3"
      >
        <div className="flex items-center justify-between">
          <h2
            id="rail-orders-heading"
            className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-ink/60"
          >
            <Package className="h-3.5 w-3.5 text-leaf" />
            <span>Orders</span>
            <span className="tabular-nums text-ink/45">({orders.length})</span>
          </h2>
        </div>

        {loading && orders.length === 0 ? (
          <div className="space-y-1.5">
            {Array.from({ length: 2 }).map((_, i) => (
              <div
                key={i}
                className="h-14 rounded-lg bg-steel motion-safe:animate-pulse"
              />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <p className="rounded-lg bg-steel/45 px-2.5 py-3 text-xs text-ink/60">
            No orders placed yet. Confirmed orders appear here with live status.
          </p>
        ) : (
          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
            {orders.map((o) => {
              const active = o.id === activeOrderId;
              const isLive =
                o.status !== "DELIVERED" && o.status !== "CANCELLED";
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onSelectOrder(o)}
                  className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                    active
                      ? "border-leaf bg-leaf/10"
                      : "border-ink/10 bg-steel/35 hover:border-ink/25 hover:bg-steel/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate font-semibold text-ink">
                      {o.restaurant.name || o.restaurant.id}
                    </span>
                    <span className="shrink-0 font-bold tabular-nums text-ink">
                      ₹{o.total_amount}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${statusBadgeStyle(
                        o.status
                      )}`}
                    >
                      {o.status.replaceAll("_", " ")}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] tabular-nums text-ink/55">
                      {isLive ? (
                        <>
                          <Clock className="h-2.5 w-2.5 text-leaf" />
                          ~{o.remaining_eta_minutes}m
                        </>
                      ) : (
                        o.id
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </nav>
  );
}
