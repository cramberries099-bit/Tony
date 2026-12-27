"use client";

import { AGENT_COLORS, type AgentMood } from "@/lib/agent-mood";
import type { AgentId } from "@/lib/types";

export function BotFace({
  id,
  mood,
  size = 46,
}: {
  id: AgentId;
  mood: AgentMood;
  size?: number;
}) {
  const palette = AGENT_COLORS[id];
  const scanning = mood === "SCANNING";
  const veto = mood === "VETO";
  const alert = mood === "ALERT";
  const profit = mood === "PROFIT";
  const executing = mood === "EXECUTING";
  const approving = mood === "APPROVING";
  const eyeY = alert ? 27 : 30;
  const eyeR = alert ? 7.2 : executing ? 6.2 : 5.6;
  const pupil = veto ? 2.1 : 2.6;
  const mouth = profit
    ? "M24 40 Q32 48 40 40"
    : veto
      ? "M25 43 Q32 39 39 43"
      : approving || executing
        ? "M25 41 Q32 45 39 41"
        : "M26 42 H38";

  return (
    <span className={`bot-face mood-${mood.toLowerCase()} ${scanning ? "scanning" : ""}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
        <defs>
          <radialGradient id={`orb-${id}`} cx="32%" cy="28%" r="70%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="28%" stopColor={palette.glow} />
            <stop offset="72%" stopColor={palette.base} />
            <stop offset="100%" stopColor={palette.shade} />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="29" fill={`url(#orb-${id})`} />
        <ellipse cx="24" cy="18" rx="10" ry="6" fill="#ffffff" opacity="0.38" />
        <g className="bot-eyes">
          <ellipse cx="23" cy={eyeY} rx={eyeR} ry={alert ? 8 : 6.4} fill="#f8fafc" />
          <ellipse cx="41" cy={eyeY} rx={eyeR} ry={alert ? 8 : 6.4} fill="#f8fafc" />
          <circle className="bot-pupil" cx="23" cy={eyeY} r={pupil} fill="#0f172a" />
          <circle className="bot-pupil" cx="41" cy={eyeY} r={pupil} fill="#0f172a" />
          <circle cx="24.2" cy={eyeY - 1.4} r="1.1" fill="#ffffff" />
          <circle cx="42.2" cy={eyeY - 1.4} r="1.1" fill="#ffffff" />
        </g>
        {veto ? (
          <>
            <path d="M16 22 L29 26" stroke="#1f2937" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M48 22 L35 26" stroke="#1f2937" strokeWidth="2.2" strokeLinecap="round" />
          </>
        ) : (
          <>
            <path d="M17 23 Q23 20 29 23" stroke={palette.shade} strokeWidth="1.6" fill="none" strokeLinecap="round" />
            <path d="M35 23 Q41 20 47 23" stroke={palette.shade} strokeWidth="1.6" fill="none" strokeLinecap="round" />
          </>
        )}
        <path d={mouth} stroke="#0f172a" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
    </span>
  );
}
