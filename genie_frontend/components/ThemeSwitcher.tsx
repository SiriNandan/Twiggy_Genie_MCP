"use client";

import React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { ThemePreference, useTheme } from "./ThemeProvider";

const OPTIONS: {
  id: ThemePreference;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
  { id: "system", label: "System", Icon: Monitor },
];

export default function ThemeSwitcher({
  compact = false,
  onHeader = false,
}: {
  compact?: boolean;
  onHeader?: boolean;
}) {
  const { preference, setPreference } = useTheme();

  return (
    <div
      role="group"
      aria-label="Color theme"
      className={`inline-flex items-center gap-0.5 rounded-lg p-0.5 ${
        onHeader
          ? "border border-white/20 bg-white/10 text-white"
          : "border border-ink/15 bg-steel text-ink"
      }`}
    >
      {OPTIONS.map(({ id, label, Icon }) => {
        const active = preference === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            title={`${label} theme`}
            onClick={() => setPreference(id)}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 ${
              onHeader
                ? active
                  ? "bg-white text-[#14532D] shadow-sm"
                  : "text-white/80 hover:text-white"
                : active
                ? "bg-leaf text-on-leaf shadow-sm"
                : "text-ink/75 hover:text-ink"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className={compact ? "hidden xl:inline" : "inline"}>
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
