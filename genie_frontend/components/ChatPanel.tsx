"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { Bot, Send, Sparkles, User } from "lucide-react";
import {
  CartState,
  OrderState,
  ToolCallTrace,
  streamChatTurn,
} from "@/lib/api";
import ToolTrace from "./ToolTrace";

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  traces: ToolCallTrace[];
  hasPendingPreview?: boolean;
}

const STARTER_PROMPTS = [
  "Order something spicy under Rs. 300 that arrives in 30 minutes, no peanuts",
  "Get me a light Jain lunch",
  "Something nice",
  "Order 8 paneer biryanis for the office",
];

export default function ChatPanel({
  token,
  sessionId,
  onSessionId,
  onCartUpdate,
  onOrderUpdate,
  externalPrompt,
  onExternalPromptConsumed,
}: {
  token: string;
  sessionId: string | null;
  onSessionId: (sid: string) => void;
  onCartUpdate: (c: CartState) => void;
  onOrderUpdate: (o: OrderState) => void;
  externalPrompt: string | null;
  onExternalPromptConsumed: () => void;
}) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (externalPrompt && !streaming) {
      sendMessage(externalPrompt);
      onExternalPromptConsumed();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPrompt]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    const userMsgId = `u-${Date.now()}`;
    const assistantId = `a-${Date.now() + 1}`;
    setInput("");
    setStreaming(true);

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
        onSession: (sid) => onSessionId(sid),
        onToolStart: (t) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    traces: [
                      ...m.traces,
                      { name: t.name, args: t.args, running: true },
                    ],
                  }
                : m
            )
          );
        },
        onToolEnd: (trace) => {
          const isPreview =
            trace.name === "preview_order" &&
            Boolean(trace.result && "confirmation_id" in trace.result);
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
                hasPendingPreview: m.hasPendingPreview || isPreview,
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
        onDone: () => {},
        onError: (err) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: m.content || `Error: ${err}` }
                : m
            )
          );
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to reach Genie";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, content: `Error: ${msg}` } : m
        )
      );
    } finally {
      setStreaming(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    sendMessage(input);
  }

  return (
    <div className="flex h-[calc(100vh-145px)] min-h-[520px] flex-col rounded-2xl border border-slate-800 bg-slate-900/70">
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/15 text-orange-400">
              <Sparkles className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-semibold text-white">
              What are you craving today?
            </h2>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              Every search, cart edit, preview, and order runs through Twiggy’s
              deterministic MCP Server with live dietary & allergen protection.
            </p>
            <div className="mt-5 grid max-w-xl gap-2 sm:grid-cols-2">
              {STARTER_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => sendMessage(p)}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-left text-xs text-slate-300 transition hover:border-orange-500/40 hover:text-white"
                >
                  “{p}”
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-3 ${
                m.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              {m.role === "assistant" && (
                <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-500/20 text-orange-400">
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-orange-500 font-medium text-slate-950"
                    : "border border-slate-800 bg-slate-950/80 text-slate-100"
                }`}
              >
                {m.role === "assistant" && <ToolTrace traces={m.traces} />}
                <div className="whitespace-pre-wrap">
                  {m.content || (streaming ? "Thinking..." : "")}
                </div>

                {m.role === "assistant" && m.hasPendingPreview && !streaming && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-800 pt-2.5">
                    <button
                      onClick={() =>
                        sendMessage("Yes, confirm and place the order.")
                      }
                      className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      Yes, Place Order
                    </button>
                    <button
                      onClick={() => sendMessage("Show me cheaper options.")}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Cheaper Options
                    </button>
                  </div>
                )}
              </div>

              {m.role === "user" && (
                <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-300">
                  <User className="h-4 w-4" />
                </div>
              )}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-800 p-3"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={streaming}
          placeholder="Ask Genie to find dishes, edit your cart ('make it two'), or track your order..."
          className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={streaming || !input.trim()}
          className="flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-orange-400 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
          Send
        </button>
      </form>
    </div>
  );
}
