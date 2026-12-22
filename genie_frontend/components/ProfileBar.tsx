"use client";

import { useState } from "react";
import { Check, Copy, LogOut, ShieldAlert, UserCheck } from "lucide-react";
import { API_BASE, UserProfile, updateProfile } from "@/lib/api";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const DIETS: UserProfile["diet"][] = ["veg", "jain", "eggetarian", "nonveg"];
const ALLERGEN_OPTIONS = [
  "peanut",
  "tree_nut",
  "shellfish",
  "dairy",
  "egg",
  "gluten",
  "soy",
];

export default function ProfileBar({
  user,
  token,
  onUserUpdated,
  onLogout,
}: {
  user: UserProfile;
  token: string;
  onUserUpdated: (u: UserProfile) => void;
  onLogout: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleDietChange(diet: UserProfile["diet"]) {
    setSaving(true);
    try {
      const updated = await updateProfile(token, { diet });
      onUserUpdated(updated);
    } finally {
      setSaving(false);
    }
  }

  async function handleCityChange(city: string) {
    setSaving(true);
    try {
      const updated = await updateProfile(token, { city });
      onUserUpdated(updated);
    } finally {
      setSaving(false);
    }
  }

  async function toggleAllergen(allergen: string) {
    setSaving(true);
    try {
      const next = user.allergens.includes(allergen)
        ? user.allergens.filter((a) => a !== allergen)
        : [...user.allergens, allergen];
      const updated = await updateProfile(token, { allergens: next });
      onUserUpdated(updated);
    } finally {
      setSaving(false);
    }
  }

  function copyMcpConfig() {
    const snippet = JSON.stringify(
      {
        mcpServers: {
          "twiggy-genie": {
            url: `${API_BASE}/mcp`,
            headers: { Authorization: `Bearer ${token}` },
          },
        },
      },
      null,
      2
    );
    navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <header className="border-b border-slate-800 bg-slate-900/90 px-4 py-3 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 font-bold text-slate-950 shadow">
            TG
          </div>
          <div>
            <h1 className="text-base font-bold text-white">Twiggy Genie</h1>
            <p className="text-xs text-slate-400">
              MCP-Powered Food Assistant ·{" "}
              <span className="text-emerald-400">{user.name}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5">
            <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span className="text-slate-400">City:</span>
            <select
              value={user.city}
              disabled={saving}
              onChange={(e) => handleCityChange(e.target.value)}
              className="bg-transparent font-medium text-white focus:outline-none"
            >
              {CITIES.map((c) => (
                <option key={c} value={c} className="bg-slate-900">
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5">
            <span className="text-slate-400">Diet:</span>
            <select
              value={user.diet}
              disabled={saving}
              onChange={(e) =>
                handleDietChange(e.target.value as UserProfile["diet"])
              }
              className="bg-transparent font-semibold uppercase text-orange-400 focus:outline-none"
            >
              {DIETS.map((d) => (
                <option key={d} value={d} className="bg-slate-900">
                  {d}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={copyMcpConfig}
            title="Copy MCP Server JSON config for Claude / Cursor / Inspector"
            className="flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-500/10 px-2.5 py-1.5 font-medium text-orange-300 transition hover:bg-orange-500/20"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? "Copied MCP Config" : "Copy /mcp Config"}
          </button>

          <button
            onClick={onLogout}
            className="flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Switch User
          </button>
        </div>
      </div>

      <div className="mx-auto mt-2.5 flex max-w-7xl flex-wrap items-center gap-1.5 text-xs">
        <span className="flex items-center gap-1 text-slate-400">
          <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
          Allergen Guardrails:
        </span>
        {ALLERGEN_OPTIONS.map((alg) => {
          const active = user.allergens.includes(alg);
          return (
            <button
              key={alg}
              disabled={saving}
              onClick={() => toggleAllergen(alg)}
              className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                active
                  ? "border border-rose-500/60 bg-rose-500/20 text-rose-200"
                  : "border border-slate-800 bg-slate-800/60 text-slate-400 hover:text-slate-200"
              }`}
            >
              {active ? `No ${alg}` : alg}
            </button>
          );
        })}
      </div>
    </header>
  );
}
