"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Loader2, Terminal, XCircle } from "lucide-react";
import { ToolCallTrace } from "@/lib/api";

export default function ToolTrace({ traces }: { traces: ToolCallTrace[] }) {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  if (!traces.length) return null;

  return (
    <div className="mb-2 space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {traces.map((t, idx) => {
          const hasError = Boolean(t.result && "error" in t.result);
          const isOpen = expandedIdx === idx;
          return (
            <button
              key={`${t.name}-${idx}`}
              type="button"
              onClick={() => setExpandedIdx(isOpen ? null : idx)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-mono transition ${
                t.running
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                  : hasError
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              }`}
            >
              {t.running ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : hasError ? (
                <XCircle className="h-3 w-3 text-rose-400" />
              ) : (
                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
              )}
              <Terminal className="h-3 w-3 opacity-70" />
              <span>mcp:{t.name}</span>
              {isOpen ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
            </button>
          );
        })}
      </div>

      {expandedIdx !== null && traces[expandedIdx] && (
        <div className="rounded-xl border border-slate-700/80 bg-slate-950/90 p-3 font-mono text-[11px] text-slate-300">
          <div className="mb-1 text-slate-400">
            Args: {JSON.stringify(traces[expandedIdx].args)}
          </div>
          {traces[expandedIdx].result && (
            <pre className="max-h-44 overflow-auto whitespace-pre-wrap text-emerald-200/90">
              {JSON.stringify(traces[expandedIdx].result, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
