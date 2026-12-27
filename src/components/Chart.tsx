"use client";

import { useEffect, useRef } from "react";
import type { Candle } from "@/lib/types";

export function Chart({
  candles,
  emaFast,
  emaSlow,
  scanning,
  label,
}: {
  candles: Candle[];
  emaFast: number[];
  emaSlow: number[];
  scanning: boolean;
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    const width = parent?.clientWidth ?? 640;
    const height = 280;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const styles = getComputedStyle(document.documentElement);
    const bg = styles.getPropertyValue("--panel-2").trim() || "#f7f9fb";
    const text = styles.getPropertyValue("--muted").trim() || "#5d6d7a";
    const green = styles.getPropertyValue("--green").trim() || "#0b8f4d";
    const red = styles.getPropertyValue("--red").trim() || "#d1263d";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    if (candles.length === 0) return;

    const pad = { l: 8, r: 64, t: 12, b: 46 };
    const plotW = width - pad.l - pad.r;
    const plotH = height - pad.t - pad.b;
    const highs = candles.map((c) => c.h);
    const lows = candles.map((c) => c.l);
    const max = Math.max(...highs, ...emaSlow, ...emaFast);
    const min = Math.min(...lows, ...emaSlow, ...emaFast);
    const span = Math.max(max - min, max * 0.002, 1e-9);
    const y = (price: number) => pad.t + ((max - price) / span) * plotH;
    const slot = plotW / candles.length;
    const maxVol = Math.max(...candles.map((c) => c.v), 1);

    ctx.strokeStyle = "rgba(120,140,155,0.25)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i += 1) {
      const gy = pad.t + (plotH / 3) * i;
      ctx.beginPath();
      ctx.moveTo(pad.l, gy);
      ctx.lineTo(width - pad.r, gy);
      ctx.stroke();
      const price = max - (span / 3) * i;
      ctx.fillStyle = text;
      ctx.font = "11px sans-serif";
      ctx.fillText(price.toPrecision(4), width - pad.r + 6, gy + 4);
    }

    candles.forEach((candle, index) => {
      const x = pad.l + index * slot + slot / 2;
      const up = candle.c >= candle.o;
      ctx.strokeStyle = up ? green : red;
      ctx.fillStyle = up ? green : red;
      ctx.beginPath();
      ctx.moveTo(x, y(candle.h));
      ctx.lineTo(x, y(candle.l));
      ctx.stroke();
      const top = y(Math.max(candle.o, candle.c));
      const bot = y(Math.min(candle.o, candle.c));
      ctx.fillRect(x - Math.max(1.5, slot * 0.28), top, Math.max(3, slot * 0.56), Math.max(1, bot - top));
      const vh = (candle.v / maxVol) * 28;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(x - Math.max(1.5, slot * 0.28), height - 8 - vh, Math.max(3, slot * 0.56), vh);
      ctx.globalAlpha = 1;
    });

    drawLine(ctx, emaFast, pad, slot, y, "#d14b8f");
    drawLine(ctx, emaSlow, pad, slot, y, "#2f6fed");

    if (scanning) {
      const pulse = (Date.now() / 400) % candles.length;
      const x = pad.l + pulse * slot;
      ctx.strokeStyle = "rgba(29,95,209,0.85)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, pad.t);
      ctx.lineTo(x, pad.t + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#1d5fd1";
      ctx.font = "11px sans-serif";
      ctx.fillText(label, Math.min(x + 6, width - 140), pad.t + 12);
    }
  }, [candles, emaFast, emaSlow, scanning, label]);

  return <canvas ref={ref} className="chart" aria-label="chart" />;
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  values: number[],
  pad: { l: number; t: number },
  slot: number,
  y: (price: number) => number,
  color: string,
) {
  if (values.length === 0) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  values.forEach((value, index) => {
    const x = pad.l + index * slot + slot / 2;
    if (index === 0) ctx.moveTo(x, y(value));
    else ctx.lineTo(x, y(value));
  });
  ctx.stroke();
}
