"use client";

import { useEffect, useMemo, useState } from "react";
import { BotCursors } from "@/components/BotCursors";
import { BotFace } from "@/components/BotFace";
import { Chart } from "@/components/Chart";
import { ConnectHub } from "@/components/ConnectHub";
import { moodFor } from "@/lib/agent-mood";
import { CAPITAL_PRESETS } from "@/lib/defaults";
import { t } from "@/lib/i18n";
import type { AgentState, DeskSnapshot, RiskLimits } from "@/lib/types";

type Tab = "positions" | "risk" | "history" | "wallet" | "news" | "approvals" | "settings";

interface InjectedWallet {
  publicKey?: { toString(): string };
  connect: () => Promise<{ publicKey: { toString(): string } }>;
  signTransaction?: (tx: unknown) => Promise<{ serialize: () => Uint8Array }>;
  signAndSendTransaction?: (tx: unknown) => Promise<{ signature: string }>;
}

export function DeskApp() {
  const [desk, setDesk] = useState<DeskSnapshot | null>(null);
  const [tab, setTab] = useState<Tab>("positions");
  const [agent, setAgent] = useState<AgentState | null>(null);
  const [liveModal, setLiveModal] = useState(false);
  const [hubOpen, setHubOpen] = useState(false);
  const [armModal, setArmModal] = useState(false);
  const [custom, setCustom] = useState("1000000");
  const [deposit, setDeposit] = useState("10");
  const [limitsDraft, setLimitsDraft] = useState<RiskLimits | null>(null);
  const [rpc, setRpc] = useState("");
  const [walletName, setWalletName] = useState("");
  const [liveNote, setLiveNote] = useState("");
  const [error, setError] = useState("");
  const [cursorsOn, setCursorsOn] = useState(true);

  useEffect(() => {
    let source: EventSource | null = null;
    let closed = false;
    const start = async () => {
      const response = await fetch("/api/desk", { cache: "no-store" });
      if (!response.ok) {
        setError("No se pudo abrir la mesa");
        return;
      }
      const snap = (await response.json()) as DeskSnapshot;
      if (closed) return;
      setDesk(snap);
      setLimitsDraft(snap.limits);
      setRpc(snap.rpcUrl);
      source = new EventSource("/api/desk/stream");
      source.onmessage = (event) => {
        const next = JSON.parse(event.data) as DeskSnapshot;
        setDesk(next);
      };
    };
    void start();
    return () => {
      closed = true;
      source?.close();
    };
  }, []);

  useEffect(() => {
    if (!desk) return;
    document.documentElement.dataset.theme = desk.theme;
    document.documentElement.lang = desk.locale;
  }, [desk]);

  const copy = t(desk?.locale ?? "es");
  const selected = desk?.watchlist.find((token) => token.mint === desk.selectedMint);

  async function act(action: string, payload: Record<string, unknown> = {}) {
    setError("");
    const response = await fetch("/api/desk/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, payload }),
    });
    const body = await response.json();
    if (!response.ok) {
      setError(body.error ?? "action_failed");
      return null;
    }
    setDesk(body as DeskSnapshot);
    return body as DeskSnapshot;
  }

  const maxDepth = useMemo(() => {
    if (!desk) return 1;
    return Math.max(...desk.book.bids.map((l) => l.size), ...desk.book.asks.map((l) => l.size), 1);
  }, [desk]);

  if (!desk) {
    return <main className="desk"><div className="panel">{error || "Abriendo la mesa…"}</div></main>;
  }

  const splitGas = desk.limits.gasReserveSol * desk.solPriceUsd;

  return (
    <main className="desk">
      <header className="topbar">
        <div className="brand"><span className="mark">GB</span> {copy.brand}</div>
        <span className="badge ok">{desk.agentsOnline} {copy.agentsOnline}</span>
        <span className="badge ok">{copy.riskVeto}</span>
        {desk.microGuard && <span className="badge micro">{copy.micro}</span>}
        {desk.circuitBreaker && <span className="badge danger">{copy.circuit}</span>}
        <span className="equity-live">{copy.equity} {money(desk.equity)}</span>
        <div className="spacer" />
        <div className="mode">
          <button className={desk.mode === "demo" ? "on" : ""} onClick={() => void act("setMode", { mode: "demo" })}>{copy.demo}</button>
          <button className={desk.mode === "live" ? "on" : ""} onClick={() => setLiveModal(true)}>{copy.live}</button>
        </div>
        <button className={desk.liveArmed ? "arm on" : "arm"} onClick={() => (desk.liveArmed ? void act("disarmLive") : setArmModal(true))}>
          {desk.liveArmed ? copy.botsArmed : copy.botsLocked}
        </button>
        {(desk.mode === "live" || desk.pending.length > 0) && <button className="ghost" onClick={() => void act("requestLiveSetup")}>{copy.requestSetup}</button>}
        <button className="connect-cta" onClick={() => setHubOpen(true)}>{copy.connectAccounts}</button>
        <button className="ghost" onClick={() => void act("locale", { locale: desk.locale === "es" ? "en" : "es" })}>{desk.locale === "es" ? "EN" : "ES"}</button>
        <button className="ghost" onClick={() => void act("theme", { theme: desk.theme === "light" ? "dark" : "light" })}>{desk.theme === "light" ? copy.dark : copy.light}</button>
        <button className="ghost" onClick={() => setCursorsOn((value) => !value)}>{cursorsOn ? copy.cursorsOn : copy.cursorsOff}</button>
        <button className="kill" onClick={() => void act("kill")}>{copy.kill}</button>
      </header>

      {error && <div className="panel down">{error}</div>}

      <section className="main">
        <div className="panel">
          <div className="chart-head">
            <div>
              <div className="pair">{desk.pairLabel}</div>
              <div className="muted">{selected ? `${selected.name} · ${selected.source} · liq ${money(selected.liquidityUsd)}` : ""}</div>
            </div>
            <div className="scan">{desk.scanning ? copy.scanning : ""}</div>
          </div>
          <div className="watch" data-bot="watch">
            {desk.watchlist.map((token) => (
              <button key={token.mint} className={token.mint === desk.selectedMint ? "on" : ""} onClick={() => void act("select", { mint: token.mint })}>
                {token.symbol}
              </button>
            ))}
          </div>
          <div className="chart-stage" data-bot="chart">
            <Chart candles={desk.candles} emaFast={desk.emaFast} emaSlow={desk.emaSlow} scanning={desk.scanning} label={copy.scanning} />
            <div className="chart-scout">
              <BotFace id="SCOUT" mood={desk.scanning ? "SCANNING" : "IDLE"} size={42} />
              <span>SCOUT</span>
            </div>
          </div>
        </div>

        <aside className="panel">
          <h2>{copy.portfolio}</h2>
          <div className="metrics">
            <div className="metric"><span>{copy.equity}</span><strong className="up">{money(desk.equity)}</strong></div>
            <div className="metric"><span>{copy.netPnl}</span><strong className={desk.netPnl >= 0 ? "up" : "down"}>{money(desk.netPnl)}</strong></div>
            <div className="metric"><span>{copy.roi}</span><strong>{desk.roiPct.toFixed(2)}%</strong></div>
            <div className="metric"><span>{copy.stack}</span><strong>{desk.stack.toFixed(3)}x</strong></div>
            <div className="metric"><span>{copy.scanned}</span><strong>{desk.scanned}</strong></div>
            <div className="metric"><span>{copy.hardStop}</span><strong>{desk.hardStopPct}%</strong></div>
            <div className="metric"><span>{copy.cash}</span><strong>{money(desk.cashUsd)}</strong></div>
            <div className="metric"><span>{copy.gas}</span><strong>{money(splitGas)}</strong></div>
            <div className="metric"><span>Vault</span><strong>{money(desk.vaultUsd)}</strong></div>
            <div className="metric"><span>Working</span><strong>{money(desk.cashUsd)}</strong></div>
          </div>
          <Spark values={desk.equityCurve} />
          <label className="row"><input type="checkbox" checked={desk.scenarioReplay} onChange={(event) => void act("scenario", { enabled: event.target.checked })} /> {copy.scenario}</label>
          <div className="muted" style={{ marginTop: 8 }}>{desk.mode === "demo" ? copy.paper : copy.realBalance} · {desk.approvalRequired ? copy.approvalRequired : copy.autoSign}</div>
          <div className="presets">
            {CAPITAL_PRESETS.map((amount) => (
              <button key={amount} onClick={() => void act("setCapital", { amount })}>{money(amount)}</button>
            ))}
          </div>
          <div className="row">
            <input value={custom} onChange={(event) => setCustom(event.target.value)} aria-label={copy.custom} />
            <button className="ghost" onClick={() => void act("setCapital", { amount: Number(custom) })}>{copy.resetCapital}</button>
          </div>
          <div className="row">
            <input value={deposit} onChange={(event) => setDeposit(event.target.value)} aria-label={copy.deposit} />
            <button className="ghost" onClick={() => void act("deposit", { amount: Number(deposit) })}>{copy.deposit}</button>
          </div>
        </aside>
      </section>

      <section className="orbs">
        {desk.agents.map((item) => (
          <button key={item.id} className={`orb ${item.status === "veto" ? "veto" : ""} mood-${moodFor(item, desk).toLowerCase()}`} onClick={() => setAgent(item)}>
            <BotFace id={item.id} mood={moodFor(item, desk)} size={48} />
            <small>{item.id}</small>
            <em>{item.lastAction}</em>
          </button>
        ))}
      </section>

      <section className="grid3">
        <div className="col" data-bot="book">
          <h2>{copy.orderBook}</h2>
          {desk.book.asks.slice().reverse().map((level) => (
            <div className="book-row ask" key={`a-${level.price}`}>
              <i className="depth" style={{ width: `${(level.size / maxDepth) * 100}%` }} />
              <span className="down">{level.price.toPrecision(5)}</span>
              <span>{level.size.toFixed(2)}</span>
            </div>
          ))}
          {desk.book.bids.map((level) => (
            <div className="book-row bid" key={`b-${level.price}`}>
              <i className="depth" style={{ width: `${(level.size / maxDepth) * 100}%` }} />
              <span className="up">{level.price.toPrecision(5)}</span>
              <span>{level.size.toFixed(2)}</span>
            </div>
          ))}
        </div>
        <div className="col" data-bot="tape">
          <h2>{copy.marketTrades}</h2>
          {desk.trades.map((trade) => (
            <div className="tape-row" key={trade.id}>
              <span className={trade.side === "buy" ? "up" : "down"}>{trade.side === "buy" ? copy.buy : copy.sell}</span>
              <span>{trade.price.toPrecision(5)}</span>
              <span>{trade.size.toFixed(1)}</span>
            </div>
          ))}
        </div>
        <div className="col" data-bot="log">
          <h2>{copy.deskLog}</h2>
          {desk.logs.slice(0, 18).map((line) => (
            <div className={`log-row ${line.level === "veto" ? "veto-line" : ""}`} key={line.id}>
              <span className="muted">{new Date(line.ts).toLocaleTimeString()}</span>
              <span className="tag">{line.agent}</span>
              <span>{line.message}</span>
            </div>
          ))}
        </div>
      </section>

      {(desk.mode === "live" || desk.pending.length > 0) && (
        <section className="panel pending-queue">
          <div className="hub-head">
            <h2>{copy.pendingOrders}</h2>
            <span className="muted">{desk.liveArmed ? copy.botsArmed : `${copy.botsLocked} · ${copy.analysisOnly}`}</span>
            {desk.mode === "live" && <button className="ghost" onClick={() => void act("requestLiveSetup")}>{copy.requestSetup}</button>}
          </div>
          {desk.pending.length === 0 ? <p className="muted">{copy.pendingEmpty}</p> : desk.pending.map((ticket) => (
            <article className="order-card" key={ticket.id}>
              <strong>{ticket.symbol} · {money(ticket.notionalUsd)}</strong>
              <span>{copy.fees} {money(ticket.feeUsd ?? 0)} · slippage {ticket.slippagePct}%</span>
              <span>NEWS {ticket.newsRegime ?? desk.news.regime} · RUG {ticket.rugScore ?? "—"} · {ticket.riskSummary ?? "RISK"}</span>
              <span className="muted">{ticket.pipeline}</span>
              <span className="muted">{ticket.newsNote}</span>
              <div className="row">
                <button className="connect-cta" onClick={() => void approveLive(ticket.id)}>{copy.executeReal}</button>
                <button className="ghost" onClick={() => void act("reject", { id: ticket.id })}>{copy.reject}</button>
              </div>
            </article>
          ))}
        </section>
      )}

      <section className="tabs">
        <div className="tablist">
          {([
            ["positions", copy.positions],
            ["risk", copy.riskLimits],
            ["history", copy.tradeHistory],
            ["wallet", copy.walletFlow],
            ["news", desk.locale === "en" ? "News Intel" : "News Intel"],
            ["approvals", desk.mode === "live" ? copy.pendingOrders : copy.approvals],
            ["settings", copy.settings],
          ] as Array<[Tab, string]>).map(([id, label]) => (
            <button key={id} data-bot={id === "history" || id === "approvals" || id === "settings" ? undefined : id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        {tab === "positions" && (
          <div data-bot="positions">
          {desk.positions.length === 0 ? <p className="muted">{copy.noPositions}</p> : (
            <table>
              <thead><tr><th>Token</th><th>Qty</th><th>Entry</th><th>Mark</th><th>Stop</th><th></th></tr></thead>
              <tbody>
                {desk.positions.map((position) => (
                  <tr key={position.id}>
                    <td>{position.symbol}</td>
                    <td>{position.qty.toFixed(2)}</td>
                    <td>{position.entryPrice.toPrecision(4)}</td>
                    <td>{position.markPrice.toPrecision(4)}</td>
                    <td>{position.stopPrice.toPrecision(4)}{position.breakEvenArmed ? " · BE" : ""}{position.trailActive ? " · trail" : ""}</td>
                    <td><button className="ghost" onClick={() => void act("close", { id: position.id })}>{copy.close}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          </div>
        )}

        {tab === "risk" && limitsDraft && (
          <div data-bot="risk">
            <p className="muted">
              {desk.microGuard ? copy.micro : "Institucional"} · {copy.hardStop} {desk.effective.hardStopPct}% · size {desk.effective.maxPositionPct}% · DD día {desk.effective.maxDailyDrawdownPct}% · RUG ≥ {desk.effective.minRugScore}
            </p>
            <div className="limits">
              <Limit label="Max position %" value={limitsDraft.maxPositionPct} onChange={(value) => setLimitsDraft({ ...limitsDraft, maxPositionPct: value })} />
              <Limit label="Max exposure %" value={limitsDraft.maxOpenExposurePct} onChange={(value) => setLimitsDraft({ ...limitsDraft, maxOpenExposurePct: value })} />
              <Limit label="Max positions" value={limitsDraft.maxConcurrentPositions} onChange={(value) => setLimitsDraft({ ...limitsDraft, maxConcurrentPositions: value })} />
              <Limit label="Hard stop %" value={limitsDraft.hardStopPct} onChange={(value) => setLimitsDraft({ ...limitsDraft, hardStopPct: value })} />
              <Limit label="Trail activate %" value={limitsDraft.trailActivatePct} onChange={(value) => setLimitsDraft({ ...limitsDraft, trailActivatePct: value })} />
              <Limit label="Trail distance %" value={limitsDraft.trailDistancePct} onChange={(value) => setLimitsDraft({ ...limitsDraft, trailDistancePct: value })} />
              <Limit label="Daily DD %" value={limitsDraft.maxDailyDrawdownPct} onChange={(value) => setLimitsDraft({ ...limitsDraft, maxDailyDrawdownPct: value })} />
              <Limit label="Weekly DD %" value={limitsDraft.maxWeeklyDrawdownPct} onChange={(value) => setLimitsDraft({ ...limitsDraft, maxWeeklyDrawdownPct: value })} />
              <Limit label="Loss streak" value={limitsDraft.consecutiveLossLimit} onChange={(value) => setLimitsDraft({ ...limitsDraft, consecutiveLossLimit: value })} />
              <Limit label="Cooldown min" value={limitsDraft.cooldownMinutes} onChange={(value) => setLimitsDraft({ ...limitsDraft, cooldownMinutes: value })} />
              <Limit label="Min liquidity" value={limitsDraft.minLiquidityUsd} onChange={(value) => setLimitsDraft({ ...limitsDraft, minLiquidityUsd: value })} />
              <Limit label="Max slippage %" value={limitsDraft.maxSlippagePct} onChange={(value) => setLimitsDraft({ ...limitsDraft, maxSlippagePct: value })} />
              <Limit label="Top 10 < %" value={limitsDraft.maxTop10Pct} onChange={(value) => setLimitsDraft({ ...limitsDraft, maxTop10Pct: value })} />
              <Limit label="Dev < %" value={limitsDraft.maxDevPct} onChange={(value) => setLimitsDraft({ ...limitsDraft, maxDevPct: value })} />
              <Limit label="Min RUG score" value={limitsDraft.minRugScore} onChange={(value) => setLimitsDraft({ ...limitsDraft, minRugScore: value })} />
              <Limit label="Micro threshold $" value={limitsDraft.microThresholdUsd} onChange={(value) => setLimitsDraft({ ...limitsDraft, microThresholdUsd: value })} />
              <Limit label="Micro size %" value={limitsDraft.microPositionPct} onChange={(value) => setLimitsDraft({ ...limitsDraft, microPositionPct: value })} />
              <Limit label="Micro stop %" value={limitsDraft.microHardStopPct} onChange={(value) => setLimitsDraft({ ...limitsDraft, microHardStopPct: value })} />
              <Limit label="Fee/size max %" value={limitsDraft.feeToSizeMaxPct} onChange={(value) => setLimitsDraft({ ...limitsDraft, feeToSizeMaxPct: value })} />
              <Limit label="Gas reserve SOL" value={limitsDraft.gasReserveSol} onChange={(value) => setLimitsDraft({ ...limitsDraft, gasReserveSol: value })} />
              <Limit label="BE trigger %" value={limitsDraft.breakEvenTriggerPct} onChange={(value) => setLimitsDraft({ ...limitsDraft, breakEvenTriggerPct: value })} />
              <Limit label="BE lock %" value={limitsDraft.breakEvenLockPct} onChange={(value) => setLimitsDraft({ ...limitsDraft, breakEvenLockPct: value })} />
              <Limit label="Profit skim %" value={limitsDraft.profitSkimPct} onChange={(value) => setLimitsDraft({ ...limitsDraft, profitSkimPct: value })} />
              <Limit label="Compound base" value={limitsDraft.compoundBaseFactor} onChange={(value) => setLimitsDraft({ ...limitsDraft, compoundBaseFactor: value })} />
              <Limit label="Compound step" value={limitsDraft.compoundStepFactor} onChange={(value) => setLimitsDraft({ ...limitsDraft, compoundStepFactor: value })} />
            </div>
            <div className="row">
              <button className="ghost" onClick={() => void act("setLimits", { limits: limitsDraft })}>{copy.saveLimits}</button>
              <button className="ghost" onClick={() => void act("resetCircuit", { confirm: true })}>{copy.resetCircuit}</button>
            </div>
          </div>
        )}

        {tab === "history" && (
          <div>
            <div className="row">
              <a className="ghost" href="/api/desk/export?format=csv">{copy.exportCsv}</a>
              <a className="ghost" href="/api/desk/export?format=json">{copy.exportJson}</a>
            </div>
            <table>
              <thead><tr><th>{copy.time}</th><th>Token</th><th>{copy.side}</th><th>PnL</th><th>Motivo</th></tr></thead>
              <tbody>
                {desk.history.map((fill) => (
                  <tr key={fill.id}>
                    <td>{new Date(fill.ts).toLocaleTimeString()}</td>
                    <td>{fill.symbol}</td>
                    <td>{fill.side}</td>
                    <td className={fill.pnlUsd >= 0 ? "up" : "down"}>{fill.pnlUsd.toFixed(2)}</td>
                    <td>{fill.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "news" && (
          <div data-bot="news">
            <div className="metrics news-metrics">
              <div className="metric"><span>Regime</span><strong>{desk.news.regime}</strong></div>
              <div className="metric"><span>Source</span><strong>{desk.news.source}</strong></div>
              <div className="metric"><span>Critical</span><strong className={desk.news.criticalNegative ? "down" : "up"}>{desk.news.criticalNegative ? "YES" : "no"}</strong></div>
              <div className="metric"><span>Headlines</span><strong>{desk.news.headlines.length}</strong></div>
            </div>
            <p className="muted">{desk.news.note}</p>
            <p className="muted">Broadcast recipients: {desk.news.recipients.join(", ")}</p>
            <table>
              <thead><tr><th>{desk.locale === "en" ? "Source" : "Fuente"}</th><th>{desk.locale === "en" ? "Headline" : "Titular"}</th><th>Sent</th><th>{desk.locale === "en" ? "Impact" : "Impacto"}</th><th>{desk.locale === "en" ? "Category" : "Categoría"}</th><th>{desk.locale === "en" ? "Received by" : "Recibido por"}</th></tr></thead>
              <tbody>
                {desk.news.headlines.map((headline) => (
                  <tr key={headline.id}>
                    <td>{headline.source}{headline.sample ? " · sample" : ""}</td>
                    <td>{headline.title}</td>
                    <td><span className={`pill ${headline.sentiment >= 0 ? "up" : "down"}`}>{headline.sentiment}</span></td>
                    <td><span className={`pill impact-${headline.impact.toLowerCase()}`}>{headline.impact}</span></td>
                    <td>{headline.category}</td>
                    <td title={desk.news.recipients.join(", ")}>{desk.news.recipients.length} agents</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "wallet" && (
          <div data-bot="wallet">
            <div className="metrics">
              <div className="metric"><span>Working capital</span><strong>{money(desk.cashflow.workingUsd)}</strong></div>
              <div className="metric"><span>Protected vault</span><strong>{money(desk.cashflow.vaultUsd)}</strong></div>
              <div className="metric"><span>Gas reserve</span><strong>{money(desk.cashflow.gasReserveUsd)}</strong></div>
              <div className="metric"><span>Inflows</span><strong>{money(desk.cashflow.inflowsUsd)}</strong></div>
              <div className="metric"><span>Realized profit</span><strong>{money(desk.cashflow.realizedProfitUsd)}</strong></div>
              <div className="metric"><span>Skimmed</span><strong>{money(desk.cashflow.skimmedUsd)}</strong></div>
              <div className="metric"><span>Reserve ratio</span><strong>{(desk.cashflow.reserveRatio * 100).toFixed(2)}%</strong></div>
              <div className="metric"><span>Cash-flow velocity</span><strong>{money(desk.cashflow.velocityUsd)}</strong></div>
            </div>
            <h2 style={{ marginTop: 12 }}>Compounding Ladder & Cash-Flow Projection</h2>
            <p className="muted">{desk.compound.note}</p>
            <div className="metrics">
              <div className="metric"><span>Floor</span><strong>{money(desk.compound.floorUsd)}</strong></div>
              <div className="metric"><span>Next milestone</span><strong>{desk.compound.nextUsd == null ? "—" : money(desk.compound.nextUsd)}</strong></div>
              <div className="metric"><span>Progress</span><strong>{desk.compound.progressPct.toFixed(1)}%</strong></div>
              <div className="metric"><span>Size factor</span><strong>{desk.compound.sizeFactor.toFixed(2)}</strong></div>
              <div className="metric"><span>Cleared steps</span><strong>{desk.compound.cleared}</strong></div>
              <div className="metric"><span>Simulated wins needed</span><strong>{desk.compound.winsNeededSim ?? "—"}</strong></div>
            </div>
            <p className="muted">Milestones: {desk.compound.milestones.map((value) => money(value)).join(" → ")}. The win count assumes a 12% gain on the current ticket and is a strategy simulation, not a guarantee.</p>
            <table>
              <thead><tr><th>Hora</th><th>Tipo</th><th>Importe</th><th>Nota</th></tr></thead>
              <tbody>
                {desk.cashflow.rotations.map((rotation) => (
                  <tr key={rotation.id}>
                    <td>{new Date(rotation.ts).toLocaleTimeString()}</td>
                    <td>{rotation.kind}</td>
                    <td>{money(rotation.amountUsd)}</td>
                    <td>{rotation.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted">{copy.walletHint}</p>
            <div className="row">
              <button className="connect-cta" onClick={() => setHubOpen(true)}>{copy.connectAccounts}</button>
            </div>
            {desk.wallet ? (
              <div className="metrics" style={{ marginTop: 8 }}>
                <div className="metric"><span>Wallet</span><strong>{desk.wallet.publicKey.slice(0, 4)}…{desk.wallet.publicKey.slice(-4)}</strong></div>
                <div className="metric"><span>SOL</span><strong>{desk.wallet.sol.toFixed(4)}</strong></div>
                <div className="metric"><span>USDC</span><strong>{desk.wallet.usdc.toFixed(2)}</strong></div>
                <div className="metric"><span>{copy.equity}</span><strong>{money(desk.wallet.equityUsd)}</strong></div>
                <div className="metric"><span>{copy.tradable}</span><strong>{money(desk.wallet.tradableUsd)}</strong></div>
                <div className="metric"><span>{copy.gas}</span><strong>{desk.wallet.gasReserveSol} SOL · {money(desk.wallet.gasReserveUsd)}</strong></div>
              </div>
            ) : <p className="muted">{walletName || "Wallet no conectada"}</p>}
            {desk.feed.fomo !== "live" && <p className="muted">{copy.sampleFomo}</p>}
            <p className="muted">{desk.feed.note}</p>
          </div>
        )}

        {tab === "approvals" && (
          desk.pending.length === 0 ? <p className="muted">{copy.pendingEmpty}</p> : desk.pending.map((ticket) => (
            <div className="row" key={ticket.id}>
              <strong>{ticket.id}</strong>
              <span>{ticket.symbol} {ticket.side} {money(ticket.notionalUsd)}</span>
              <button className="ghost" onClick={() => void approveLive(ticket.id)}>{desk.mode === "live" ? copy.executeReal : copy.approve}</button>
              <button className="ghost" onClick={() => void act("reject", { id: ticket.id })}>{copy.reject}</button>
            </div>
          ))
        )}

        {tab === "settings" && (
          <div className="settings">
            <div className="row"><button className="connect-cta" onClick={() => setHubOpen(true)}>{copy.connectAccounts}</button></div>
            <label>{copy.rpc}<input value={rpc} onChange={(event) => setRpc(event.target.value)} /></label>
            <div className="row"><button className="ghost" onClick={() => void act("rpc", { rpcUrl: rpc })}>{copy.apply}</button></div>
            <p>{copy.integrations}</p>
            <ul>
              <li>PUMPFOMO_API_KEY: {desk.integrations.pumpfomo ? copy.configured : copy.missing}</li>
              <li>JUPITER_API_KEY: {desk.integrations.jupiter ? copy.configured : copy.missing}</li>
              <li>SOLANA_RPC_URL: {desk.integrations.helius ? copy.configured : copy.missing}</li>
              <li>CRYPTOPANIC_API_KEY: {desk.integrations.cryptopanic ? copy.configured : copy.missing}</li>
              <li>X_BEARER_TOKEN: {desk.integrations.xBearer ? copy.configured : copy.missing}</li>
            </ul>
            <p className="muted">DexScreener {desk.feed.dexscreener} · Fomo {desk.feed.fomo} · simulador {desk.feed.simulator ? "on" : "off"}</p>
            {liveNote && <p>{liveNote}</p>}
          </div>
        )}
      </section>

      {agent && (
        <aside className="drawer">
          <button className="ghost" onClick={() => setAgent(null)}>{copy.close}</button>
          <h2>{copy.inspector}: {agent.id}</h2>
          <p>{agent.lastAction}</p>
          <h3>{copy.rules}</h3>
          <ul>{agent.rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
          <h3>{copy.skills}</h3>
          <ul>{agent.skills.map((skill) => <li key={skill}>{skill}</li>)}</ul>
          <h3>{copy.decisions}</h3>
          <ul>{agent.decisions.map((decision) => <li key={`${decision.ts}-${decision.summary}`}>{decision.vote} · {decision.summary}</li>)}</ul>
          {agent.id === "COMPOUND" && (
            <div>
              <h3>Compounding Ladder</h3>
              <p className="muted">{desk.compound.note}</p>
              <p>Floor {money(desk.compound.floorUsd)} · next {desk.compound.nextUsd == null ? "—" : money(desk.compound.nextUsd)} · {desk.compound.progressPct.toFixed(1)}%</p>
              <p>Size factor {desk.compound.sizeFactor.toFixed(2)} · simulated wins {desk.compound.winsNeededSim ?? "—"}</p>
            </div>
          )}
          {agent.id === "CASHFLOW" && (
            <div>
              <h3>Treasury</h3>
              <p>Working {money(desk.cashflow.workingUsd)} · vault {money(desk.cashflow.vaultUsd)} · gas {money(desk.cashflow.gasReserveUsd)}</p>
            </div>
          )}
        </aside>
      )}

      {hubOpen && (
        <ConnectHub
          desk={desk}
          rpc={rpc}
          onRpc={setRpc}
          onClose={() => setHubOpen(false)}
          onAct={act}
          onConnect={connect}
          onArm={() => setArmModal(true)}
        />
      )}

      {armModal && (
        <div className="modal">
          <div className="card">
            <h2>{copy.armBots}</h2>
            <p>{copy.armWarning}</p>
            <div className="row">
              <button className="ghost" onClick={() => setArmModal(false)}>{copy.cancel}</button>
              <button className="kill" onClick={() => { setArmModal(false); void act("armLive", { confirm: true }); }}>{copy.confirmArm}</button>
            </div>
          </div>
        </div>
      )}

      {liveModal && (
        <div className="modal">
          <div className="card">
            <h2>{copy.live}</h2>
            <p>{copy.liveWarning}</p>
            <div className="row">
              <button className="ghost" onClick={() => setLiveModal(false)}>{copy.cancel}</button>
              <button className="kill" onClick={() => { setLiveModal(false); void act("setMode", { mode: "live", confirm: true }); }}>{copy.confirmLive}</button>
            </div>
          </div>
        </div>
      )}
      <BotCursors desk={desk} enabled={cursorsOn} />
    </main>
  );

  async function connect(kind: "phantom" | "solflare" | "backpack") {
    const provider = injected(kind);
    if (!provider) {
      setError(`${kind} no está instalada en este navegador`);
      return;
    }
    const result = await provider.connect();
    const publicKey = result.publicKey.toString();
    setWalletName(kind);
    await act("wallet", { publicKey, provider: kind, watchOnly: false });
    setHubOpen(true);
  }

  async function approveLive(id: string) {
    const ticket = desk?.pending.find((item) => item.id === id);
    const snap = await act("approve", { id, confirm: true });
    if (!snap || snap.mode !== "live" || !ticket || !snap.wallet || snap.wallet.watchOnly) return;
    const built = await fetch("/api/live/build", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        publicKey: snap.wallet.publicKey,
        action: ticket.side,
        mint: ticket.mint,
        ticketId: ticket.id,
        amount: ticket.side === "buy" ? ticket.notionalUsd / snap.solPriceUsd : ticket.qty,
        denominatedInSol: ticket.side === "buy",
        slippagePct: Math.min(ticket.slippagePct, snap.limits.maxSlippagePct),
        priorityFeeSol: snap.effective.priorityFeeSol,
        pool: "auto",
      }),
    });
    const payload = await built.json();
    if (!built.ok || !payload.transaction) {
      setLiveNote(payload.error ?? "build_failed");
      return;
    }
    const simulated = await fetch("/api/live/simulate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ transaction: payload.transaction }),
    });
    const sim = await simulated.json();
    if (!sim.ok) {
      setLiveNote(`Simulación rechazada: ${JSON.stringify(sim.err)}`);
      return;
    }
    setLiveNote(`${copy.simulate}: ok. ${copy.signSend} desde la wallet.`);
    const provider = injected("phantom") ?? injected("solflare") ?? injected("backpack");
    if (!provider?.signAndSendTransaction) return;
    const { VersionedTransaction } = await import("@solana/web3.js");
    const tx = VersionedTransaction.deserialize(Uint8Array.from(atob(payload.transaction), (c) => c.charCodeAt(0)));
    const sent = await provider.signAndSendTransaction(tx);
    setLiveNote(`Enviada ${sent.signature}`);
  }
}

function Limit({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label>
      {label}
      <input type="number" value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function Spark({ values }: { values: number[] }) {
  const width = 280;
  const height = 42;
  if (values.length < 2) return <svg className="spark" viewBox={`0 0 ${width} ${height}`} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 1e-6);
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * width;
    const y = height - ((value - min) / span) * (height - 4) - 2;
    return `${x},${y}`;
  }).join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <polyline fill="none" stroke="currentColor" strokeWidth="1.6" points={points} />
    </svg>
  );
}

function money(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}

function injected(kind: "phantom" | "solflare" | "backpack"): InjectedWallet | null {
  const win = window as unknown as {
    solana?: InjectedWallet;
    solflare?: InjectedWallet;
    backpack?: InjectedWallet;
  };
  if (kind === "phantom") return win.solana ?? null;
  if (kind === "solflare") return win.solflare ?? null;
  return win.backpack ?? null;
}
