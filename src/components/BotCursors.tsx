"use client";

import { useEffect, useRef } from "react";
import { BotFace } from "@/components/BotFace";
import { AGENT_COLORS, cursorTarget, moodFor } from "@/lib/agent-mood";
import type { DeskSnapshot } from "@/lib/types";

interface CursorState {
  x: number;
  y: number;
  tx: number;
  ty: number;
  rippleAt: number;
}

const TIPS_ES: Record<string, string> = {
  NEWS: "NEWS: verificando titulares",
  SCOUT: "SCOUT: escaneando velas",
  RUG: "RUG: Top 10 < 20% ✓",
  WHALE: "WHALE: siguiendo clusters",
  SNIPER: "SNIPER: preparando entrada",
  RISK: "RISK: validando stop -12%",
  EXIT: "EXIT: vigilando trail",
  SHILL: "SHILL: leyendo hype",
  SIGNAL: "SIGNAL: leyendo flujo",
  JOURNAL: "JOURNAL: anotando decisión",
  CASHFLOW: "CASHFLOW: apartando 30% a bóveda",
  COMPOUND: "COMPOUND: revisando hitos",
  CHIEF: "CHIEF: coordinando el ciclo",
};

const TIPS_EN: Record<string, string> = {
  NEWS: "NEWS: checking headlines",
  SCOUT: "SCOUT: scanning candles",
  RUG: "RUG: Top 10 < 20% ✓",
  WHALE: "WHALE: tracking clusters",
  SNIPER: "SNIPER: preparing entry",
  RISK: "RISK: checking the -12% stop",
  EXIT: "EXIT: watching the trail",
  SHILL: "SHILL: reading hype",
  SIGNAL: "SIGNAL: reading flow",
  JOURNAL: "JOURNAL: recording the decision",
  CASHFLOW: "CASHFLOW: skimming 30% to vault",
  COMPOUND: "COMPOUND: checking milestones",
  CHIEF: "CHIEF: coordinating the cycle",
};

export function BotCursors({ desk, enabled }: { desk: DeskSnapshot; enabled: boolean }) {
  const deskRef = useRef(desk);
  const nodes = useRef<Record<string, HTMLDivElement | null>>({});
  const state = useRef<Record<string, CursorState>>({});
  deskRef.current = desk;
  const tips = desk.locale === "en" ? TIPS_EN : TIPS_ES;

  useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    const tick = () => {
      const snap = deskRef.current;
      snap.agents.forEach((agent, index) => {
        const targetName = cursorTarget(agent.id);
        const matches = [...document.querySelectorAll(`[data-bot="${targetName}"]`)];
        const node = matches.find((item) => !(item instanceof HTMLButtonElement)) ?? matches[0] ?? document.querySelector(`[data-bot="log"]`);
        const rect = node?.getBoundingClientRect();
        const current = state.current[agent.id] ?? {
          x: 28 + index * 16,
          y: 96 + (index % 4) * 14,
          tx: 48,
          ty: 140,
          rippleAt: 0,
        };
        if (rect) {
          const wobble = Math.sin(Date.now() / 640 + index) * 8;
          current.tx = rect.left + 16 + ((index * 41) % Math.max(28, rect.width - 48)) + wobble;
          current.ty = rect.top + 18 + ((index * 29) % Math.max(24, rect.height - 36));
        }
        current.x += (current.tx - current.x) * 0.09;
        current.y += (current.ty - current.y) * 0.09;
        if (Math.hypot(current.tx - current.x, current.ty - current.y) < 7 && Date.now() - current.rippleAt > 1800) {
          current.rippleAt = Date.now();
        }
        state.current[agent.id] = current;
        const el = nodes.current[agent.id];
        if (el) {
          el.style.transform = `translate(${current.x}px, ${current.y}px)`;
          el.classList.toggle("click", Date.now() - current.rippleAt < 420);
        }
      });
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div className="bot-cursors" aria-hidden="true">
      {desk.agents.map((agent) => (
        <div
          key={agent.id}
          ref={(node) => {
            nodes.current[agent.id] = node;
          }}
          className="bot-cursor"
          style={{ ["--cursor" as string]: AGENT_COLORS[agent.id].base }}
        >
          <span className="bot-cursor-pointer" />
          <BotFace id={agent.id} mood={moodFor(agent, desk)} size={22} />
          <span className="bot-cursor-pill">{agent.id}</span>
          <span className="bot-cursor-tip">{tips[agent.id]}</span>
          <span className="bot-ripple" />
        </div>
      ))}
    </div>
  );
}
