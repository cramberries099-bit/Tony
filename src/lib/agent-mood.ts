import type { AgentId, AgentState, DeskSnapshot } from "./types";

export type AgentMood = "SCANNING" | "APPROVING" | "VETO" | "EXECUTING" | "PROFIT" | "ALERT" | "IDLE";

export const AGENT_COLORS: Record<AgentId, { base: string; glow: string; shade: string }> = {
  NEWS: { base: "#14b8c8", glow: "#67e8f9", shade: "#0e7490" },
  CHIEF: { base: "#334155", glow: "#94a3b8", shade: "#0f172a" },
  SCOUT: { base: "#3b82f6", glow: "#93c5fd", shade: "#1d4ed8" },
  RUG: { base: "#f97316", glow: "#fdba74", shade: "#c2410c" },
  WHALE: { base: "#14b8a6", glow: "#5eead4", shade: "#0f766e" },
  SNIPER: { base: "#8b5cf6", glow: "#c4b5fd", shade: "#6d28d9" },
  RISK: { base: "#f43f5e", glow: "#fda4af", shade: "#be123c" },
  EXIT: { base: "#f59e0b", glow: "#fcd34d", shade: "#b45309" },
  SHILL: { base: "#0ea5e9", glow: "#7dd3fc", shade: "#0369a1" },
  SIGNAL: { base: "#22c55e", glow: "#86efac", shade: "#15803d" },
  JOURNAL: { base: "#64748b", glow: "#cbd5e1", shade: "#334155" },
  CASHFLOW: { base: "#10b981", glow: "#6ee7b7", shade: "#047857" },
  COMPOUND: { base: "#a855f7", glow: "#d8b4fe", shade: "#7e22ce" },
};

export function moodFor(agent: AgentState, desk: Pick<DeskSnapshot, "scanning" | "news" | "circuitBreaker" | "killSwitch" | "history" | "positions" | "vaultUsd">): AgentMood {
  const action = agent.lastAction.toLowerCase();
  if (desk.killSwitch || desk.circuitBreaker) return "ALERT";
  if (agent.status === "veto" || action.includes("veto") || action.includes("block")) return "VETO";
  if (agent.id === "NEWS" && desk.news?.criticalNegative) return "ALERT";
  if (agent.id === "RISK" && (action.includes("cooldown") || action.includes("circuit"))) return "ALERT";
  if (agent.id === "EXIT" && desk.history[0]?.side === "sell" && (desk.history[0]?.pnlUsd ?? 0) > 0) return "PROFIT";
  if (agent.id === "CASHFLOW" && desk.vaultUsd > 0 && action.includes("skim")) return "PROFIT";
  if (agent.id === "SNIPER" && (action.includes("route") || action.includes("buy") || action.includes("fill"))) return "EXECUTING";
  if (action.includes("pass") || action.includes("buy") || action.includes("consensus") || action.includes("ready")) return "APPROVING";
  if (agent.status === "busy" || desk.scanning || action.includes("scan") || action.includes("broadcast") || agent.id === "SCOUT") return "SCANNING";
  if (agent.status === "idle") return "IDLE";
  return agent.status === "online" ? "SCANNING" : "IDLE";
}

export function cursorTarget(agent: AgentId): string {
  switch (agent) {
    case "NEWS":
    case "SHILL":
      return "news";
    case "SCOUT":
    case "SIGNAL":
      return "chart";
    case "RUG":
      return "watch";
    case "WHALE":
      return "tape";
    case "SNIPER":
      return "book";
    case "RISK":
      return "risk";
    case "EXIT":
      return "positions";
    case "CASHFLOW":
    case "COMPOUND":
      return "wallet";
    case "JOURNAL":
    case "CHIEF":
      return "log";
  }
}
