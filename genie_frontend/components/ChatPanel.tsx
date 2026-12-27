"use client";

import React, {
  FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Code2,
  Edit3,
  MessageSquarePlus,
  RotateCcw,
  Send,
} from "lucide-react";
import {
  CartState,
  ChatSessionSummary,
  OrderPreview,
  OrderState,
  ToolCallTrace,
  UserProfile,
  fetchChatSessionMessages,
  fetchChatSessions,
  formatFriendlyError,
  streamChatTurn,
} from "@/lib/api";
import ChatResultCards from "./ChatResultCards";
import MarkdownText from "./MarkdownText";
import TiffinGenie, { GenieMood } from "./TiffinGenie";
import ToolTrace, { describeToolActivity } from "./ToolTrace";

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  traces: ToolCallTrace[];
  previewPayload?: OrderPreview;
  failedPrompt?: string;
}

const STARTER_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 minutes",
  "Get me a comforting light Jain lunch",
  "Find top-rated South Indian tiffin near me",
  "Order 10 Paneer Butter Masalas for the office",
];

function extractPreviewFromTraces(
  traces: ToolCallTrace[]
): OrderPreview | undefined {
  for (let i = traces.length - 1; i >= 0; i--) {
    const t = traces[i];
    if (
      t.name === "preview_order" &&
      t.result &&
      typeof t.result.confirmation_id === "string"
    ) {
      return t.result as unknown as OrderPreview;
    }
  }
  return undefined;
}

export default function ChatPanel({
  token,
  user,
  cart,
  busyDishId,
  sessionId,
  onSessionId,
  onSessionsChanged,
  onCartUpdate,
  onOrderUpdate,
  onOpenRestaurant,
  onMutateDish,
  onOpenOrderPreview,
  onGenieActivityChange,
  externalPrompt,
  onExternalPromptConsumed,
}: {
  token: string;
  user: UserProfile;
  cart: CartState;
  busyDishId: string | null;
  sessionId: string | null;
  onSessionId: (sid: string | null) => void;
  onSessionsChanged?: (sessions: ChatSessionSummary[]) => void;
  onCartUpdate: (c: CartState) => void;
  onOrderUpdate: (o: OrderState) => void;
  onOpenRestaurant: (restaurantId: string) => void;
  onMutateDish: (opts: {
    dishId: string;
    dishName: string;
    restaurantName?: string;
    quantity: number;
    setQuantity?: boolean;
  }) => Promise<void>;
  onOpenOrderPreview?: (preview: OrderPreview) => void;
  onGenieActivityChange?: (mood: GenieMood | null, text: string | null) => void;
  externalPrompt: string | null;
  onExternalPromptConsumed: () => void;
}) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [slowTurnNotice, setSlowTurnNotice] = useState(false);
  const [showDeveloperJson, setShowDeveloperJson] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const hydratedInitialRef = useRef(false);
  const loadedSessionRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const refreshSessions = useCallback(async () => {
    try {
      const res = await fetchChatSessions(token);
      const list = res.sessions || [];
      onSessionsChanged?.(list);
      return list;
    } catch {
      return [];
    }
  }, [token, onSessionsChanged]);

  const loadSessionMessages = useCallback(
    async (targetSessionId: string) => {
      setLoadingHistory(true);
      try {
        const res = await fetchChatSessionMessages(token, targetSessionId);
        loadedSessionRef.current = res.session_id;
        onSessionId(res.session_id);
        setMessages(
          (res.messages || []).map((m) => {
            const traces = (m.tool_calls || []).map((tc) => ({
              ...tc,
              running: false,
            }));
            return {
              id: m.id,
              role: m.role,
              content: m.content,
              traces,
              previewPayload: extractPreviewFromTraces(traces),
            };
          })
        );
      } catch {
        // Ignore missing session
      } finally {
        setLoadingHistory(false);
      }
    },
    [token, onSessionId]
  );

  useEffect(() => {
    hydratedInitialRef.current = false;
    loadedSessionRef.current = null;
    setMessages([]);
  }, [token]);

  useEffect(() => {
    if (hydratedInitialRef.current) return;
    hydratedInitialRef.current = true;
    refreshSessions().then((list) => {
      if (list.length > 0 && !sessionId && !externalPrompt) {
        loadSessionMessages(list[0].id);
      }
    });
  }, [refreshSessions, loadSessionMessages, sessionId, externalPrompt]);

  // Sync when user selects a conversation or "New chat" from HistorySidebar
  useEffect(() => {
    if (streaming) return;
    if (sessionId === null && loadedSessionRef.current !== null) {
      loadedSessionRef.current = null;
      setMessages([]);
      return;
    }
    if (sessionId && sessionId !== loadedSessionRef.current) {
      loadSessionMessages(sessionId);
    }
  }, [sessionId, streaming, loadSessionMessages]);

  // Show calm "Genie is busy, retrying…" indicator if a turn takes >6.5s (e.g. backoff)
  useEffect(() => {
    if (!streaming) {
      setSlowTurnNotice(false);
      return;
    }
    const timer = setTimeout(() => setSlowTurnNotice(true), 6500);
    return () => clearTimeout(timer);
  }, [streaming]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (externalPrompt && !streaming) {
      sendMessage(externalPrompt);
      onExternalPromptConsumed();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPrompt, streaming]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    const userMsgId = `u-${Date.now()}`;
    const assistantId = `a-${Date.now() + 1}`;
    setInput("");
    setStreaming(true);
    onGenieActivityChange?.("searching", "Checking safe kitchens…");

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: trimmed, traces: [] },
      { id: assistantId, role: "assistant", content: "", traces: [] },
    ]);

    try {
      await streamChatTurn({
        token,
        message: trimmed,
        sessionId,
        onSession: (sid) => {
          loadedSessionRef.current = sid;
          onSessionId(sid);
        },
        onToolStart: (t) => {
          const traceObj: ToolCallTrace = {
            name: t.name,
            args: t.args,
            running: true,
          };
          const statusLabel = describeToolActivity(
            traceObj,
            user.diet,
            user.allergens
          );
          const mood: GenieMood =
            t.name === "add_to_cart" || t.name === "view_cart"
              ? "cart"
              : t.name === "preview_order"
              ? "preview"
              : t.name === "get_menu" && user.allergens.length > 0
              ? "guardrail"
              : "searching";
          onGenieActivityChange?.(mood, statusLabel);

          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, traces: [...m.traces, traceObj] }
                : m
            )
          );
        },
        onToolEnd: (trace) => {
          const maybePreview =
            trace.name === "preview_order" &&
            trace.result &&
            typeof trace.result.confirmation_id === "string"
              ? (trace.result as unknown as OrderPreview)
              : undefined;

          if (maybePreview) {
            onGenieActivityChange?.("preview", "Bill ready for your nod");
          }

          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== assistantId) return m;
              const idx = m.traces.findIndex(
                (x) => x.running && x.name === trace.name
              );
              const nextTraces = [...m.traces];
              if (idx >= 0) {
                nextTraces[idx] = { ...trace, running: false };
              } else {
                nextTraces.push({ ...trace, running: false });
              }
              return {
                ...m,
                traces: nextTraces,
                previewPayload: maybePreview || m.previewPayload,
              };
            })
          );
        },
        onCartUpdate,
        onOrderUpdate,
        onToken: (delta) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: m.content + delta } : m
            )
          );
        },
        onDone: () => {
          refreshSessions();
        },
        onError: (err) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: m.content || err,
                    failedPrompt: trimmed,
                  }
                : m
            )
          );
        },
      });
    } catch (err) {
      const friendly = formatFriendlyError(err);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: friendly, failedPrompt: trimmed }
            : m
        )
      );
    } finally {
      setStreaming(false);
      onGenieActivityChange?.(null, null);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    sendMessage(input);
  }

  function handleStartNewChat() {
    loadedSessionRef.current = null;
    onSessionId(null);
    setMessages([]);
  }

  return (
    <div className="flex h-[calc(100vh-190px)] min-h-[540px] flex-col overflow-hidden rounded-2xl border border-ink/12 bg-surface shadow-sm">
      {/* Compact Chat Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/10 bg-steel/45 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <TiffinGenie
            mood={streaming ? "searching" : "idle"}
            size="sm"
          />
          <div>
            <div className="font-display text-sm font-bold text-ink">
              Ask Genie
            </div>
            <div className="text-[11px] text-ink/60">
              Same `/mcp` tools &amp; safety filters as external MCP clients
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleStartNewChat}
              disabled={streaming}
              className="inline-flex items-center gap-1 rounded-lg border border-ink/15 bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink transition hover:bg-steel disabled:opacity-45"
            >
              <MessageSquarePlus className="h-3.5 w-3.5 text-leaf" />
              <span>New chat</span>
            </button>
          )}

          <button
            type="button"
            aria-pressed={showDeveloperJson}
            onClick={() => setShowDeveloperJson((v) => !v)}
            title="Toggle raw MCP tool arguments and JSON output"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              showDeveloperJson
                ? "border-leaf bg-leaf text-on-leaf"
                : "border-ink/15 bg-surface text-ink/70 hover:text-ink"
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>Dev JSON</span>
          </button>
        </div>
      </div>

      {/* Messages Stream */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {loadingHistory ? (
          <div className="space-y-3 py-6">
            <div className="ml-auto h-10 w-56 rounded-2xl bg-steel motion-safe:animate-pulse" />
            <div className="h-24 w-72 rounded-2xl bg-steel/75 motion-safe:animate-pulse" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <TiffinGenie
              mood={user.allergens.length > 0 ? "guardrail" : "idle"}
              size="lg"
            />
            <h2 className="mt-3 font-display text-xl font-bold text-ink sm:text-2xl">
              What should we pack in your tiffin?
            </h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-ink/65 sm:text-sm">
              State your budget, spice level, or delivery window. Nothing is
              ordered until you review the itemized bill and confirm.
            </p>
            <div className="mt-5 grid w-full max-w-xl gap-2 sm:grid-cols-2">
              {STARTER_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => sendMessage(p)}
                  className="rounded-xl border border-ink/12 bg-steel/45 p-3 text-left text-xs font-semibold text-ink transition hover:border-leaf hover:bg-leaf/10"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-2.5 ${
                m.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[94%] rounded-2xl px-4 py-3 text-sm sm:max-w-[86%] ${
                  m.role === "user"
                    ? "bg-leaf font-medium text-on-leaf"
                    : "border border-ink/12 bg-steel/30 text-ink"
                }`}
              >
                {m.role === "assistant" && (
                  <ToolTrace
                    traces={m.traces}
                    showDeveloperJson={showDeveloperJson}
                    userDiet={user.diet}
                    userAllergens={user.allergens}
                  />
                )}

                {m.role === "user" ? (
                  <div className="whitespace-pre-wrap">{m.content}</div>
                ) : m.content ? (
                  <MarkdownText content={m.content} />
                ) : streaming ? (
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink/70">
                    <Clock className="h-3.5 w-3.5 text-marigold" />
                    <span>
                      {slowTurnNotice
                        ? "Genie is busy, retrying…"
                        : "Checking kitchens & safety filters…"}
                    </span>
                  </div>
                ) : null}

                {/* Retry Action on Failed Assistant Turn */}
                {m.role === "assistant" && m.failedPrompt && !streaming && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-chilli/35 bg-chilli/10 px-3 py-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-chilli" />
                      Turn interrupted
                    </span>
                    <button
                      type="button"
                      onClick={() => sendMessage(m.failedPrompt!)}
                      className="inline-flex items-center gap-1 rounded-lg bg-leaf px-2.5 py-1 text-xs font-semibold text-on-leaf"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Retry
                    </button>
                  </div>
                )}

                {/* Horizontal Restaurant & Dish Cards */}
                {m.role === "assistant" && (
                  <ChatResultCards
                    traces={m.traces}
                    cart={cart}
                    busyDishId={busyDishId}
                    onOpenRestaurant={onOpenRestaurant}
                    onMutateDish={onMutateDish}
                  />
                )}

                {/* Inline Bill Card with Confirm & Edit */}
                {m.role === "assistant" && m.previewPayload && !streaming && (() => {
                  const previewCid = m.previewPayload.confirmation_id;
                  const msgIdx = messages.findIndex((x) => x.id === m.id);
                  const alreadyPlaced = messages
                    .slice(msgIdx)
                    .some((later) =>
                      later.traces.some(
                        (tr) =>
                          tr.name === "place_order" &&
                          tr.result &&
                          !tr.result.isError &&
                          !("error" in tr.result) &&
                          typeof tr.result.id === "string"
                      )
                    );

                  return (
                    <div className="mt-3 rounded-2xl border border-ink/15 bg-surface p-3.5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/10 pb-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-display text-sm font-bold text-ink">
                              {m.previewPayload.restaurant?.name || "Bill preview"}
                            </span>
                            {alreadyPlaced ? (
                              <span className="rounded-md bg-leaf/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-leaf">
                                Order placed
                              </span>
                            ) : (
                              <span className="rounded-md bg-marigold/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink">
                                Not ordered yet
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] tabular-nums text-ink/65">
                            Subtotal ₹{m.previewPayload.subtotal} · Delivery{" "}
                            {m.previewPayload.delivery_fee === 0
                              ? "FREE"
                              : `₹${m.previewPayload.delivery_fee}`}{" "}
                            · GST ₹{m.previewPayload.taxes}
                            {m.previewPayload.eta_minutes != null
                              ? ` · ~${m.previewPayload.eta_minutes}m`
                              : ""}
                          </div>
                        </div>
                        <div className="font-display text-base font-bold tabular-nums text-ink">
                          ₹{m.previewPayload.total_amount}
                        </div>
                      </div>

                      {!alreadyPlaced && (
                        <div
                          data-confirmation-id={previewCid}
                          className="mt-2.5 flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="text-[11px] text-ink/65">
                            {m.previewPayload.requires_high_value_confirm
                              ? "Above ₹2,000 — requires extra confirmation tick"
                              : "Confirm to send this tiffin to the kitchen"}
                          </span>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setInput("Update my tiffin: ");
                                inputRef.current?.focus();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-ink/15 bg-steel/60 px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-steel"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (onOpenOrderPreview) {
                                  onOpenOrderPreview(m.previewPayload!);
                                } else {
                                  sendMessage("yes");
                                }
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-leaf px-3.5 py-1.5 text-xs font-bold text-on-leaf transition hover:opacity-95"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Confirm · ₹{m.previewPayload.total_amount}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Rate-Limited / Slow Retry Banner */}
      {streaming && slowTurnNotice && (
        <div
          role="status"
          className="border-t border-marigold/40 bg-marigold/15 px-4 py-1.5 text-xs font-semibold text-ink"
        >
          Genie is busy, retrying…
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-ink/10 bg-surface p-3"
      >
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={streaming}
          placeholder="Ask for a dish, tweak quantity ('make it 2'), or reply 'yes' to confirm…"
          className="flex-1 rounded-lg border border-ink/20 bg-steel/40 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/45 focus:border-leaf focus:bg-surface focus:outline-none"
        />
        <button
          type="submit"
          disabled={streaming || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-leaf px-4 py-2.5 text-sm font-semibold text-on-leaf transition hover:opacity-95 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </div>
  );
}
