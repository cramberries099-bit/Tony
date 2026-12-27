import { randomUUID } from "node:crypto";
import { Connection, PublicKey } from "@solana/web3.js";
import { initialAgents, refreshAgentParams } from "./agents";
import { runConsensus } from "./consensus";
import { cloneLimits, DEFAULT_LIMITS, DEFAULT_RPC, DEMO_STARTING_EQUITY, USDC_MINT } from "./defaults";
import { applySkim, emptyCashFlow, reserveRatio } from "./cashflow";
import { applyCompoundSize, evaluateLadder } from "./compound";
import { initialStop, manageExit } from "./exit";
import { fetchSolPriceUsd, pullPublicFeeds } from "./feeds";
import {
  assertWatchAddress,
  cleanClans,
  cleanHandle,
  emptyConnectors,
  probeConnector,
  type ConnectorId,
  type ConnectorSecrets,
} from "./connectors";
import { cooldownMs, demoPriceNudge, demoWantsWin, preferDemoScanIndex, DEMO_LOSS_COOLDOWN_MS, DEMO_TOKEN_COOLDOWN_MS } from "./demo-loop";
import { canQueueLiveProposal, liveExecutionDecision } from "./live-gate";
import { poolForVenue } from "./live-tx";
import { fetchNewsBrief, neutralBrief } from "./news";
import type { ConsensusResult } from "./consensus";
import { onPumpToken, pumpPortalStatus } from "./pumpportal";
import { buildBook, ema, seedMarkets, tickMarket, upsertExternalToken, applyLiquidityShock, type SimBook } from "./market";
import { effectiveLimits, isMicroCapital, splitBalance } from "./micro";
import { simulatePaperFill } from "./paper";
import { appendJournal, loadSnapshot, saveSnapshot } from "./persist";
import { drawdownPct, shouldTripCircuit } from "./risk";
import { assertPublicRpcUrl } from "./safe-url";
import type {
  AgentId,
  DeskSnapshot,
  Fill,
  LogLine,
  Position,
  RiskLimits,
  Ticket,
  TokenMarket,
  WalletView,
} from "./types";

interface DeskRuntime {
  owner: string;
  books: SimBook[];
  state: DeskSnapshot;
  tokenCooldowns: Record<string, number>;
  scanCursor: number;
  lastScan: number;
  lastPersist: number;
  lastFeed: number;
  lastProbe: number;
  scenarioStep: number;
  dirty: boolean;
  secrets: ConnectorSecrets;
}

const boot = globalThis as unknown as { deskLoop?: boolean; deskRuntimes?: Map<string, DeskRuntime> };
boot.deskRuntimes ??= new Map<string, DeskRuntime>();
const runtimes = boot.deskRuntimes;

export async function getDesk(owner: string): Promise<DeskRuntime> {
  ensureLoop();
  const existing = runtimes.get(owner);
  if (existing) return existing;
  const runtime = await createRuntime(owner);
  runtimes.set(owner, runtime);
  return runtime;
}

export function snapshotOf(runtime: DeskRuntime): DeskSnapshot {
  refreshDerived(runtime);
  return structuredClone(runtime.state);
}

function ensureLoop() {
  if (boot.deskLoop) return;
  boot.deskLoop = true;
  setInterval(() => {
    for (const runtime of runtimes.values()) {
      try {
        tick(runtime);
      } catch (error) {
        log(runtime, "DESK", "warn", error instanceof Error ? error.message : "tick_failed");
      }
    }
  }, 900);
  setInterval(() => {
    for (const runtime of runtimes.values()) {
      void refreshFeeds(runtime);
      void persist(runtime);
    }
  }, 12_000);
}

async function createRuntime(owner: string): Promise<DeskRuntime> {
  const saved = await loadSnapshot(owner).catch(() => null);
  const solPriceUsd = 148;
  const books = seedMarkets(solPriceUsd);
  const state = saved ? revive(saved, books, solPriceUsd) : freshState(books, solPriceUsd);
  const runtime: DeskRuntime = {
    owner,
    books,
    state,
    tokenCooldowns: {},
    scanCursor: 0,
    lastScan: 0,
    lastPersist: 0,
    lastFeed: 0,
    lastProbe: 0,
    scenarioStep: 0,
    dirty: true,
    secrets: {},
  };
  if (!saved) {
    log(runtime, "RISK", "info", "RISK veto enabled");
    log(runtime, "CHIEF", "info", "CHIEF Auto · no sign-off");
    log(runtime, "SIGNAL", "info", "SIGNAL Flow monitor");
    log(runtime, "RUG", "info", "RUG Top 10 < 20%");
    log(runtime, "WHALE", "info", "WHALE Cluster scan");
    log(runtime, "EXIT", "info", "EXIT Trail enabled");
    log(runtime, "DESK", "info", "Demo capital $1,000,000.00 · paper trading");
  }
  onPumpToken((token) => {
    upsertExternalToken(runtime.books, token, runtime.state.solPriceUsd);
    runtime.state.feed.pumpportal = "live";
  });
  void refreshFeeds(runtime);
  return runtime;
}

function freshState(books: SimBook[], solPriceUsd: number): DeskSnapshot {
  const limits = cloneLimits(DEFAULT_LIMITS);
  const selected = books[0].token;
  return {
    mode: "demo",
    liveConfirmed: false,
    liveArmed: false,
    locale: "es",
    theme: "light",
    equity: DEMO_STARTING_EQUITY,
    cashUsd: DEMO_STARTING_EQUITY,
    startingEquity: DEMO_STARTING_EQUITY,
    netPnl: 0,
    roiPct: 0,
    stack: 1,
    scanned: 0,
    hardStopPct: limits.hardStopPct,
    microGuard: false,
    riskVetoEnabled: true,
    circuitBreaker: false,
    circuitReason: "",
    killSwitch: false,
    approvalRequired: false,
    autoSignOff: true,
    agentsOnline: 13,
    vaultUsd: 0,
    cashflow: emptyCashFlow(DEMO_STARTING_EQUITY, limits.gasReserveSol * solPriceUsd),
    compound: evaluateLadder({ equityUsd: DEMO_STARTING_EQUITY, startEquity: DEMO_STARTING_EQUITY, milestones: limits.compoundMilestones }),
    news: neutralBrief(),
    selectedMint: selected.mint,
    pairLabel: `${selected.symbol}/SOL`,
    solPriceUsd,
    candles: books[0].candles,
    emaFast: [],
    emaSlow: [],
    book: buildBook(selected.priceUsd, selected.liquidityUsd),
    trades: [],
    logs: [],
    positions: [],
    history: [],
    pending: [],
    limits,
    effective: limits,
    agents: initialAgents(limits),
    equityCurve: [DEMO_STARTING_EQUITY],
    wallet: null,
    feed: {
      dexscreener: "idle",
      pumpportal: "fallback",
      fomo: "sample",
      simulator: true,
      note: "Public feeds warming up. Simulator keeps the desk live.",
    },
    scenarioReplay: false,
    watchlist: books.map((book) => book.token),
    scanning: true,
    dayStartEquity: DEMO_STARTING_EQUITY,
    weekStartEquity: DEMO_STARTING_EQUITY,
    consecutiveLosses: 0,
    cooldownUntil: 0,
    rpcUrl: process.env.SOLANA_RPC_URL?.trim() || DEFAULT_RPC,
    integrations: {
      pumpfomo: Boolean(process.env.PUMPFOMO_API_KEY),
      jupiter: Boolean(process.env.JUPITER_API_KEY),
      helius: Boolean(process.env.SOLANA_RPC_URL),
      cryptopanic: Boolean(process.env.CRYPTOPANIC_API_KEY),
      xBearer: Boolean(process.env.X_BEARER_TOKEN),
    },
    connectors: emptyConnectors(),
  };
}

function revive(saved: DeskSnapshot, books: SimBook[], solPriceUsd: number): DeskSnapshot {
  const limits = { ...cloneLimits(DEFAULT_LIMITS), ...saved.limits, takeProfits: saved.limits?.takeProfits ?? DEFAULT_LIMITS.takeProfits };
  return {
    ...freshState(books, solPriceUsd),
    ...saved,
    limits,
    agents: initialAgents(limits),
    candles: books[0].candles,
    watchlist: books.map((book) => book.token),
    selectedMint: books.some((book) => book.token.mint === saved.selectedMint) ? saved.selectedMint : books[0].token.mint,
    vaultUsd: saved.vaultUsd ?? 0,
    cashflow: saved.cashflow ?? emptyCashFlow(saved.cashUsd ?? DEMO_STARTING_EQUITY, limits.gasReserveSol * solPriceUsd),
    compound: saved.compound ?? evaluateLadder({ equityUsd: saved.equity ?? DEMO_STARTING_EQUITY, startEquity: saved.startingEquity ?? DEMO_STARTING_EQUITY, milestones: limits.compoundMilestones }),
    news: saved.news ?? neutralBrief(),
    integrations: {
      pumpfomo: Boolean(process.env.PUMPFOMO_API_KEY),
      jupiter: Boolean(process.env.JUPITER_API_KEY),
      helius: Boolean(process.env.SOLANA_RPC_URL),
      cryptopanic: Boolean(process.env.CRYPTOPANIC_API_KEY),
      xBearer: Boolean(process.env.X_BEARER_TOKEN),
    },
    connectors: saved.connectors ?? emptyConnectors(),
    wallet: saved.wallet
      ? {
          ...saved.wallet,
          watchOnly: saved.wallet.watchOnly === true,
          provider: saved.wallet.provider ?? (saved.wallet.watchOnly ? "watch" : "phantom"),
        }
      : null,
    liveArmed: false,
  };
}

function tick(runtime: DeskRuntime) {
  const state = runtime.state;
  let shock = 0;
  if (state.scenarioReplay) {
    runtime.scenarioStep += 1;
    shock = advanceScenario(runtime);
  }
  for (const book of runtime.books) {
    const selectedShock = book.token.mint === state.selectedMint ? shock : 0;
    const trade = tickMarket(book, state.solPriceUsd, selectedShock);
    if (trade && book.token.mint === state.selectedMint) {
      state.trades.unshift(trade);
      if (state.trades.length > 36) state.trades.pop();
    }
  }
  if (state.mode === "demo") {
    for (const position of state.positions) {
      const book = runtime.books.find((item) => item.token.mint === position.mint);
      if (!book) continue;
      const pnlPct = ((book.token.priceUsd - position.entryPrice) / position.entryPrice) * 100;
      const nudge = demoPriceNudge({
        mode: "demo",
        ageMs: Date.now() - position.openedAt,
        pnlPct,
        wantWin: demoWantsWin(position.id),
      });
      if (nudge !== 1) book.token.priceUsd = Math.max(book.token.priceUsd * 0.05, book.token.priceUsd * nudge);
    }
  }
  manageOpenPositions(runtime);
  markEquity(runtime);
  tripBreakers(runtime);
  if (Date.now() - runtime.lastScan > 3500) {
    scan(runtime);
    runtime.lastScan = Date.now();
  }
  refreshDerived(runtime);
  runtime.dirty = true;
}

function advanceScenario(runtime: DeskRuntime): number {
  const book = selectedBook(runtime);
  if (runtime.scenarioStep === 4 && runtime.state.positions.length === 0) {
    forceDemoEntry(runtime, book.token, Math.min(runtime.state.cashUsd * 0.01, runtime.state.equity * 0.01));
  }
  if (runtime.scenarioStep === 10) {
    applyLiquidityShock(book, 0.08);
    log(runtime, "EXIT", "warn", "Liquidity vanish · stop may gap");
    log(runtime, "RISK", "veto", "RISK VETO liquidity_floor");
  }
  if (runtime.scenarioStep === 16) {
    runtime.state.scenarioReplay = false;
    runtime.scenarioStep = 0;
    log(runtime, "DESK", "info", "Scenario replay complete");
  }
  return runtime.scenarioStep >= 10 && runtime.scenarioStep < 16 ? -0.18 : 0;
}

function scan(runtime: DeskRuntime) {
  const state = runtime.state;
  state.scanning = true;
  const scanIndex = preferDemoScanIndex({
    mode: state.mode,
    scanCursor: runtime.scanCursor,
    openPositions: state.positions.length,
    maxPositions: effectiveLimits(state.limits, state.equity).maxConcurrentPositions,
    books: runtime.books.map((item) => ({ symbol: item.token.symbol, mint: item.token.mint })),
    tokenCooldowns: runtime.tokenCooldowns,
    now: Date.now(),
  });
  const book = runtime.books[scanIndex] ?? runtime.books[0];
  runtime.scanCursor += 1;
  state.scanned += 1;
  const token = book.token;
  const news = state.news ?? neutralBrief();
  state.news = news;
  setAgent(runtime, "NEWS", news.criticalNegative ? "veto" : "busy", `NEWS ${news.regime}`);
  log(runtime, "NEWS", news.criticalNegative ? "veto" : "info", `NEWS broadcast ${news.regime} → ${news.recipients.join(", ")}`);
  setAgent(runtime, "SCOUT", "busy", `${token.symbol} ${token.source}`);

  const micro = isMicroCapital(state.equity, state.limits.microThresholdUsd);
  const limits = effectiveLimits(state.limits, state.equity);
  const tradeUsd = sizeTrade(runtime, limits.maxPositionPct, micro);
  const result = runConsensus({
    token,
    limits: state.limits,
    news,
    risk: {
      equityUsd: workingEquity(state),
      cashUsd: state.cashUsd,
      solPriceUsd: state.solPriceUsd,
      openPositions: state.positions.length,
      openExposureUsd: exposure(state),
      dailyDrawdownPct: drawdownPct(state.equity, state.dayStartEquity),
      weeklyDrawdownPct: drawdownPct(state.equity, state.weekStartEquity),
      consecutiveLosses: state.consecutiveLosses,
      cooldownUntil: state.cooldownUntil,
      now: Date.now(),
      tokenCooldownUntil: runtime.tokenCooldowns[token.mint] ?? 0,
      circuitBreaker: state.circuitBreaker,
      killSwitch: state.killSwitch,
      tradeUsd,
      slippagePct: 0.6,
      simulationOk: true,
      mode: state.mode,
    },
  });

  for (const vote of result.votes) {
    const agent = state.agents.find((item) => item.id === vote.agent);
    if (!agent) continue;
    agent.lastAction = vote.summary;
    agent.status = vote.vote === "VETO" || vote.vote === "BLOCK" ? "veto" : "online";
    agent.decisions.unshift(vote);
    agent.decisions = agent.decisions.slice(0, 12);
  }

  log(runtime, "SCOUT", "info", `SCOUT ${token.symbol} · ${token.source}`);
  log(runtime, "RUG", result.votes.find((vote) => vote.agent === "RUG")?.vote === "PASS" ? "info" : "veto", `RUG ${token.symbol} ${token.rugScore}/100 · top10 ${token.top10Pct.toFixed(1)}%`);
  log(runtime, "WHALE", "info", `WHALE cluster ${token.whaleScore}`);
  log(runtime, "SIGNAL", "info", `SIGNAL flow ${token.signalScore}`);

  if (!result.risk.allowed) {
    log(runtime, "RISK", "veto", `RISK VETO ${token.symbol} · ${result.risk.vetoes.join(", ")}`);
    setAgent(runtime, "RISK", "veto", result.risk.vetoes[0] ?? "veto");
    return;
  }
  if (!result.execute) {
    setAgent(runtime, "CHIEF", "idle", "no consensus");
    return;
  }

  log(runtime, "RISK", "info", `RISK PASS ${token.symbol} · size $${tradeUsd.toFixed(2)}`);
  const ticket = makeTicket(runtime, token, tradeUsd, result);
  if (state.mode === "live") {
    if (!canQueueLiveProposal({ mode: "live", liveArmed: state.liveArmed, killSwitch: state.killSwitch, requestedByUser: false })) {
      log(runtime, "CHIEF", "info", `LIVE disarmed · analysis only · ${token.symbol}`);
      return;
    }
    state.pending.unshift(ticket);
    log(runtime, "CHIEF", "warn", `Pending your order · ${ticket.id}`);
    return;
  }
  if (state.approvalRequired) {
    state.pending.unshift(ticket);
    log(runtime, "CHIEF", "warn", `Approval required · ${ticket.id}`);
    return;
  }
  fillTicket(runtime, ticket, token);
}

function proposeLiveSetup(runtime: DeskRuntime): boolean {
  const state = runtime.state;
  if (!canQueueLiveProposal({ mode: state.mode, liveArmed: state.liveArmed, killSwitch: state.killSwitch, requestedByUser: true })) {
    return false;
  }
  const skipped: string[] = [];
  for (const book of runtime.books) {
    const token = book.token;
    const micro = isMicroCapital(state.equity, state.limits.microThresholdUsd);
    const limits = effectiveLimits(state.limits, state.equity);
    const tradeUsd = sizeTrade(runtime, limits.maxPositionPct, micro);
    const result = runConsensus({
      token,
      limits: state.limits,
      news: state.news ?? neutralBrief(),
      risk: {
        equityUsd: workingEquity(state),
        cashUsd: state.cashUsd,
        solPriceUsd: state.solPriceUsd,
        openPositions: state.positions.length,
        openExposureUsd: exposure(state),
        dailyDrawdownPct: drawdownPct(state.equity, state.dayStartEquity),
        weeklyDrawdownPct: drawdownPct(state.equity, state.weekStartEquity),
        consecutiveLosses: state.consecutiveLosses,
        cooldownUntil: state.cooldownUntil,
        now: Date.now(),
        tokenCooldownUntil: runtime.tokenCooldowns[token.mint] ?? 0,
        circuitBreaker: state.circuitBreaker,
        killSwitch: state.killSwitch,
        tradeUsd,
        slippagePct: 0.6,
        simulationOk: true,
        mode: state.mode,
      },
    });
    if (!result.execute) {
      skipped.push(`${token.symbol} ${result.reason}`);
      continue;
    }
    const ticket = makeTicket(runtime, token, tradeUsd, result);
    state.pending.unshift(ticket);
    log(runtime, "CHIEF", "warn", `Pending your order · ${ticket.id} · requested`);
    return true;
  }
  if (skipped.length > 0) log(runtime, "CHIEF", "info", `No live setup · ${skipped.slice(0, 4).join(" · ")}`);
  return false;
}

function sizeTrade(runtime: DeskRuntime, positionPct: number, micro: boolean): number {
  const state = runtime.state;
  const bookEquity = workingEquity(state);
  const { tradableUsd } = splitBalance(bookEquity, state.limits.gasReserveSol, state.solPriceUsd);
  const capped = micro
    ? Math.max(0, tradableUsd * (positionPct / 100))
    : Math.max(0, Math.min(state.cashUsd - state.limits.gasReserveSol * state.solPriceUsd, bookEquity * (positionPct / 100)));
  const ladder = evaluateLadder({
    equityUsd: state.equity,
    startEquity: state.startingEquity,
    milestones: state.limits.compoundMilestones,
    baseFactor: state.limits.compoundBaseFactor,
    stepFactor: state.limits.compoundStepFactor,
    positionUsd: capped,
  });
  state.compound = ladder;
  const sized = applyCompoundSize(capped, ladder.sizeFactor);
  setAgent(runtime, "COMPOUND", "online", `ladder x${ladder.sizeFactor.toFixed(2)} · floor ${ladder.floorUsd.toFixed(0)}`);
  return sized;
}

function makeTicket(runtime: DeskRuntime, token: TokenMarket, notionalUsd: number, result?: ConsensusResult): Ticket {
  const now = Date.now();
  const feeUsd = runtime.state.limits.priorityFeeSol * runtime.state.solPriceUsd;
  return {
    id: `HG-${new Date(now).toISOString().slice(0, 10).replaceAll("-", "")}-${String(runtime.state.pending.length + runtime.state.history.length + 1).padStart(2, "0")}`,
    createdAt: now,
    expiresAt: now + 30 * 60_000,
    mint: token.mint,
    symbol: token.symbol,
    side: "buy",
    notionalUsd,
    qty: notionalUsd / token.priceUsd,
    limitPrice: token.priceUsd,
    slippagePct: 0.6,
    pool: poolForVenue(token.venue),
    stopPrice: initialStop(token.priceUsd, runtime.state.limits, runtime.state.equity),
    riskPass: result?.risk.allowed ?? true,
    vetoes: result?.risk.vetoes ?? [],
    status: "pending",
    mode: runtime.state.mode,
    feeUsd,
    newsRegime: result?.news.regime ?? runtime.state.news?.regime ?? "NEUTRAL",
    newsNote: result?.news.note ?? "",
    rugScore: token.rugScore,
    riskSummary: result?.risk.allowed ? "RISK PASS" : `RISK VETO ${(result?.risk.vetoes ?? []).join(", ")}`,
    pipeline: "NEWS → SCOUT → RUG → WHALE → SIGNAL → CASHFLOW → COMPOUND → RISK → CHIEF",
  };
}

function fillTicket(runtime: DeskRuntime, ticket: Ticket, token: TokenMarket) {
  if (runtime.state.mode === "live") {
    ticket.status = "approved";
    runtime.state.pending.unshift(ticket);
    log(runtime, "SNIPER", "warn", `LIVE ticket ${ticket.id} waiting for wallet signature`);
    return;
  }
  const fill = simulatePaperFill({
    side: "buy",
    notionalUsd: ticket.notionalUsd,
    midPrice: token.priceUsd,
    liquidityUsd: token.liquidityUsd,
    maxSlippagePct: runtime.state.limits.maxSlippagePct,
    priorityFeeUsd: runtime.state.limits.priorityFeeSol * runtime.state.solPriceUsd,
  });
  if (!fill.filled) {
    log(runtime, "SNIPER", "warn", `SNIPER reject ${token.symbol} · ${fill.reason}`);
    return;
  }
  const cost = fill.notionalUsd + fill.feeUsd;
  if (cost > runtime.state.cashUsd) {
    log(runtime, "RISK", "veto", "RISK VETO insufficient cash");
    return;
  }
  runtime.state.cashUsd -= cost;
  const position: Position = {
    id: randomUUID(),
    mint: token.mint,
    symbol: token.symbol,
    qty: fill.qty,
    entryPrice: fill.price,
    costUsd: cost,
    markPrice: token.priceUsd,
    peakPrice: fill.price,
    stopPrice: initialStop(fill.price, runtime.state.limits, runtime.state.equity),
    trailActive: false,
    breakEvenArmed: false,
    tpFilled: [],
    openedAt: Date.now(),
    mode: "demo",
  };
  runtime.state.positions.unshift(position);
  recordFill(runtime, {
    id: randomUUID(),
    ts: Date.now(),
    mint: token.mint,
    symbol: token.symbol,
    side: "buy",
    qty: fill.qty,
    price: fill.price,
    notionalUsd: fill.notionalUsd,
    feeUsd: fill.feeUsd,
    slippagePct: fill.slippagePct,
    pnlUsd: 0,
    reason: fill.reason,
    mode: "demo",
  });
  ticket.status = "filled";
  log(runtime, "SNIPER", "fill", `SNIPER BUY ${token.symbol} $${fill.notionalUsd.toFixed(2)} @ ${fill.price.toPrecision(4)}`);
  log(runtime, "JOURNAL", "info", `JOURNAL entry ${ticket.id}`);
}

function forceDemoEntry(runtime: DeskRuntime, token: TokenMarket, notionalUsd: number) {
  if (runtime.state.mode === "live") {
    log(runtime, "DESK", "warn", "Scenario replay stays analysis-only in LIVE");
    return;
  }
  const ticket = makeTicket(runtime, token, Math.max(10, notionalUsd));
  fillTicket(runtime, ticket, token);
}

function manageOpenPositions(runtime: DeskRuntime) {
  const state = runtime.state;
  for (const position of [...state.positions]) {
    const book = runtime.books.find((item) => item.token.mint === position.mint);
    if (!book) continue;
    position.markPrice = book.token.priceUsd;
    position.peakPrice = Math.max(position.peakPrice, position.markPrice);
    const action = manageExit({
      position,
      price: position.markPrice,
      liquidityUsd: book.token.liquidityUsd,
      limits: state.news?.criticalNegative
        ? { ...state.limits, trailDistancePct: Math.min(state.limits.trailDistancePct, 4), microTrailDistancePct: Math.min(state.limits.microTrailDistancePct, 3) }
        : state.limits,
      equityUsd: state.equity,
    });
    position.stopPrice = action.stopPrice;
    position.trailActive = action.trailActive;
    position.breakEvenArmed = action.breakEvenArmed;
    position.tpFilled = action.tpFilled;
    if (action.kind === "hold") continue;
    closePosition(runtime, position, action.sellQty, action.reason, book.token.liquidityUsd);
  }
}

function closePosition(runtime: DeskRuntime, position: Position, qty: number, reason: string, liquidityUsd: number) {
  const sellQty = Math.min(position.qty, qty);
  if (!(sellQty > 0)) return;
  const notional = sellQty * position.markPrice;
  const fill = simulatePaperFill({
    side: "sell",
    notionalUsd: Math.max(notional, 0.01),
    midPrice: position.markPrice,
    liquidityUsd: Math.max(liquidityUsd, 1),
    maxSlippagePct: reason === "liquidity_vanish" ? 80 : Math.max(runtime.state.limits.maxSlippagePct, 8),
    priorityFeeUsd: runtime.state.limits.priorityFeeSol * runtime.state.solPriceUsd,
  });
  const proceeds = fill.filled ? fill.notionalUsd - fill.feeUsd : notional * 0.2;
  const costBasis = position.costUsd * (sellQty / position.qty);
  const pnl = proceeds - costBasis;
  runtime.state.cashUsd += Math.max(0, proceeds);
  if (pnl > 0) {
    const skimmed = applySkim({
      cashUsd: runtime.state.cashUsd,
      vaultUsd: runtime.state.vaultUsd,
      pnlUsd: pnl,
      skimPct: runtime.state.limits.profitSkimPct,
    });
    runtime.state.cashUsd = skimmed.cashUsd;
    runtime.state.vaultUsd = skimmed.vaultUsd;
    runtime.state.cashflow.realizedProfitUsd += pnl;
    runtime.state.cashflow.skimmedUsd += skimmed.skimUsd;
    runtime.state.cashflow.vaultUsd = skimmed.vaultUsd;
    runtime.state.cashflow.rotations.unshift({
      id: randomUUID(),
      ts: Date.now(),
      kind: "skim",
      amountUsd: skimmed.skimUsd,
      note: `Skim ${runtime.state.limits.profitSkimPct}% of ${position.symbol} profit`,
    });
    runtime.state.cashflow.rotations = runtime.state.cashflow.rotations.slice(0, 40);
    log(runtime, "CASHFLOW", "fill", `CASHFLOW skim $${skimmed.skimUsd.toFixed(2)} → vault · working $${skimmed.cashUsd.toFixed(2)}`);
  }
  position.qty -= sellQty;
  position.costUsd -= costBasis;
  recordFill(runtime, {
    id: randomUUID(),
    ts: Date.now(),
    mint: position.mint,
    symbol: position.symbol,
    side: "sell",
    qty: sellQty,
    price: fill.price || position.markPrice,
    notionalUsd: fill.notionalUsd || notional,
    feeUsd: fill.feeUsd,
    slippagePct: fill.slippagePct,
    pnlUsd: pnl,
    reason,
    mode: position.mode,
  });
  log(runtime, "EXIT", pnl >= 0 ? "fill" : "warn", `EXIT ${reason} ${position.symbol} PnL ${pnl.toFixed(2)}`);
  if (position.qty <= 1e-9) {
    runtime.state.positions = runtime.state.positions.filter((item) => item.id !== position.id);
    if (pnl < 0) {
      runtime.state.consecutiveLosses += 1;
      runtime.tokenCooldowns[position.mint] = Date.now() + cooldownMs(runtime.state.mode, runtime.state.limits.tokenCooldownMinutes, DEMO_TOKEN_COOLDOWN_MS);
      const limit = effectiveLimits(runtime.state.limits, runtime.state.equity).consecutiveLossLimit;
      if (runtime.state.consecutiveLosses >= limit) {
        runtime.state.cooldownUntil = Date.now() + cooldownMs(runtime.state.mode, runtime.state.limits.cooldownMinutes, DEMO_LOSS_COOLDOWN_MS);
        log(runtime, "RISK", "veto", `RISK cooldown · ${runtime.state.consecutiveLosses} losses`);
      }
    } else {
      runtime.state.consecutiveLosses = 0;
    }
  }
}

function recordFill(runtime: DeskRuntime, fill: Fill) {
  runtime.state.history.unshift(fill);
  runtime.state.history = runtime.state.history.slice(0, 200);
}

function markEquity(runtime: DeskRuntime) {
  const marked = runtime.state.positions.reduce((sum, position) => sum + position.qty * position.markPrice, 0);
  runtime.state.equity = runtime.state.cashUsd + runtime.state.vaultUsd + marked;
  runtime.state.netPnl = runtime.state.equity - runtime.state.startingEquity;
  runtime.state.roiPct = runtime.state.startingEquity > 0 ? (runtime.state.netPnl / runtime.state.startingEquity) * 100 : 0;
  runtime.state.stack = runtime.state.startingEquity > 0 ? runtime.state.equity / runtime.state.startingEquity : 1;
  runtime.state.equityCurve.push(runtime.state.equity);
  if (runtime.state.equityCurve.length > 180) runtime.state.equityCurve.shift();
}

function tripBreakers(runtime: DeskRuntime) {
  const state = runtime.state;
  if (state.circuitBreaker) return;
  const reason = shouldTripCircuit({
    dailyDrawdownPct: drawdownPct(state.equity, state.dayStartEquity),
    weeklyDrawdownPct: drawdownPct(state.equity, state.weekStartEquity),
    limits: state.limits,
    equityUsd: state.equity,
  });
  if (!reason) return;
  state.circuitBreaker = true;
  state.circuitReason = reason;
  log(runtime, "RISK", "veto", `RISK VETO circuit breaker · ${reason}`);
}

function refreshDerived(runtime: DeskRuntime) {
  const state = runtime.state;
  const book = selectedBook(runtime);
  state.selectedMint = book.token.mint;
  state.pairLabel = `${book.token.symbol}/SOL`;
  state.candles = book.candles;
  const closes = book.candles.map((candle) => candle.c);
  state.emaFast = ema(closes, 9);
  state.emaSlow = ema(closes, 21);
  state.book = buildBook(book.token.priceUsd, book.token.liquidityUsd);
  state.watchlist = runtime.books.map((item) => item.token);
  state.vaultUsd ??= 0;
  state.cashflow ??= emptyCashFlow(state.cashUsd, state.limits.gasReserveSol * state.solPriceUsd);
  if (state.agents.length !== 13) state.agents = initialAgents(state.limits);
  state.news ??= neutralBrief();
  state.connectors ??= emptyConnectors();
  state.liveArmed = state.liveArmed === true && state.mode === "live" && !state.killSwitch;
  state.pending = state.pending.map((ticket) => ({
    ...ticket,
    feeUsd: ticket.feeUsd ?? 0,
    newsRegime: ticket.newsRegime ?? state.news?.regime ?? "NEUTRAL",
    newsNote: ticket.newsNote ?? "",
    rugScore: ticket.rugScore ?? 0,
    riskSummary: ticket.riskSummary ?? (ticket.riskPass ? "RISK PASS" : "RISK"),
    pool: ticket.pool ?? "auto",
    pipeline: ticket.pipeline ?? "NEWS → SCOUT → RUG → WHALE → SIGNAL → CASHFLOW → COMPOUND → RISK → CHIEF",
  }));
  state.integrations = integrationFlags(runtime);
  state.effective = effectiveLimits(state.limits, workingEquity(state));
  const gasUsd = state.limits.gasReserveSol * state.solPriceUsd;
  state.cashflow.workingUsd = state.cashUsd;
  state.cashflow.vaultUsd = state.vaultUsd;
  state.cashflow.gasReserveUsd = gasUsd;
  state.cashflow.reserveRatio = reserveRatio(state.vaultUsd, state.equity);
  state.cashflow.velocityUsd = state.history.slice(0, 12).reduce((sum, fill) => sum + fill.notionalUsd, 0);
  state.compound = evaluateLadder({
    equityUsd: state.equity,
    startEquity: state.startingEquity,
    milestones: state.limits.compoundMilestones,
    baseFactor: state.limits.compoundBaseFactor,
    stepFactor: state.limits.compoundStepFactor,
  });
  state.microGuard = isMicroCapital(state.equity, state.limits.microThresholdUsd);
  state.hardStopPct = state.effective.hardStopPct;
  if (state.mode === "live") {
    state.autoSignOff = false;
    state.approvalRequired = true;
    state.liveArmed = state.liveArmed === true && !state.killSwitch;
  } else if (state.autoSignOff) {
    state.approvalRequired = false;
  }
  refreshAgentParams(state.agents, state.effective);
  state.agentsOnline = state.agents.length;
  const split = splitBalance(state.equity, state.limits.gasReserveSol, state.solPriceUsd);
  if (state.wallet) {
    state.wallet.gasReserveSol = state.limits.gasReserveSol;
    state.wallet.gasReserveUsd = split.reserveUsd;
    state.wallet.tradableUsd = Math.max(0, state.wallet.equityUsd - split.reserveUsd);
  }
}

function selectedBook(runtime: DeskRuntime): SimBook {
  return runtime.books.find((book) => book.token.mint === runtime.state.selectedMint) ?? runtime.books[0];
}

function exposure(state: DeskSnapshot): number {
  return state.positions.reduce((sum, position) => sum + position.qty * position.markPrice, 0);
}

function setAgent(runtime: DeskRuntime, id: AgentId, status: DeskSnapshot["agents"][number]["status"], action: string) {
  const agent = runtime.state.agents.find((item) => item.id === id);
  if (!agent) return;
  agent.status = status;
  agent.lastAction = action;
}

function log(runtime: DeskRuntime, agent: LogLine["agent"], level: LogLine["level"], message: string) {
  const line: LogLine = { id: randomUUID(), ts: Date.now(), agent, level, message };
  runtime.state.logs.unshift(line);
  runtime.state.logs = runtime.state.logs.slice(0, 120);
  void appendJournal(runtime.owner, line).catch(() => undefined);
}

async function persist(runtime: DeskRuntime) {
  if (!runtime.dirty) return;
  runtime.dirty = false;
  await saveSnapshot(runtime.owner, snapshotOf(runtime)).catch(() => {
    runtime.dirty = true;
  });
}

async function refreshFeeds(runtime: DeskRuntime) {
  if (Date.now() - runtime.lastFeed < 10_000) return;
  runtime.lastFeed = Date.now();
  const sol = await fetchSolPriceUsd();
  if (sol) runtime.state.solPriceUsd = sol;
  const pull = await pullPublicFeeds(secretOf(runtime, "pumpfomo"));
  runtime.state.feed = pull.status;
  runtime.state.feed.pumpportal = pumpPortalStatus();
  runtime.state.news = await fetchNewsBrief(secretOf(runtime, "cryptopanic")).catch(() => neutralBrief());
  runtime.state.integrations = integrationFlags(runtime);
  log(runtime, "NEWS", "info", `NEWS refresh ${runtime.state.news.regime} · ${runtime.state.news.headlines.length} headlines · ${runtime.state.news.source}`);
  for (const token of pull.tokens) {
    if (!token.mint) continue;
    upsertExternalToken(runtime.books, token, runtime.state.solPriceUsd);
  }
  if (pull.tokens.length > 0) {
    log(runtime, "SCOUT", "info", `SCOUT live feed · ${pull.tokens.length} tokens`);
  }
}

export async function applyAction(owner: string, action: string, payload: Record<string, unknown>): Promise<DeskSnapshot> {
  const runtime = await getDesk(owner);
  const state = runtime.state;
  switch (action) {
    case "select": {
      const mint = String(payload.mint ?? "");
      if (runtime.books.some((book) => book.token.mint === mint)) state.selectedMint = mint;
      break;
    }
    case "setCapital": {
      const amount = Number(payload.amount);
      if (!(amount > 0) || amount > 50_000_000) throw new Error("invalid_capital");
      flattenAll(runtime, "capital_reset");
      runtime.tokenCooldowns = {};
      state.mode = "demo";
      state.liveArmed = false;
      state.pending = [];
      state.cashUsd = amount;
      state.vaultUsd = 0;
      state.cashflow = emptyCashFlow(amount, state.limits.gasReserveSol * state.solPriceUsd);
      state.equity = amount;
      state.startingEquity = amount;
      state.dayStartEquity = amount;
      state.weekStartEquity = amount;
      state.equityCurve = [amount];
      state.consecutiveLosses = 0;
      state.cooldownUntil = 0;
      state.circuitBreaker = false;
      state.killSwitch = false;
      log(runtime, "DESK", "info", `Demo capital reset to $${amount.toLocaleString("en-US")}`);
      break;
    }
    case "deposit": {
      const amount = Number(payload.amount);
      if (!(amount > 0) || amount > 50_000_000) throw new Error("invalid_deposit");
      state.cashUsd += amount;
      state.cashflow.inflowsUsd += amount;
      state.cashflow.rotations.unshift({
        id: randomUUID(),
        ts: Date.now(),
        kind: "inflow",
        amountUsd: amount,
        note: "Working capital deposit",
      });
      state.startingEquity += amount;
      log(runtime, "CASHFLOW", "info", `CASHFLOW inflow $${amount.toFixed(2)} → working capital`);
      state.dayStartEquity += amount;
      state.weekStartEquity += amount;
      log(runtime, "DESK", "info", `Deposit +$${amount.toLocaleString("en-US")}`);
      break;
    }
    case "setLimits": {
      state.limits = sanitizeLimits(payload.limits);
      refreshAgentParams(state.agents, state.limits);
      log(runtime, "RISK", "info", "Risk limits updated");
      break;
    }
    case "setMode": {
      const mode = payload.mode === "live" ? "live" : "demo";
      if (mode === "live" && payload.confirm !== true) throw new Error("live_confirmation_required");
      state.mode = mode;
      state.liveConfirmed = mode === "live";
      state.liveArmed = false;
      state.autoSignOff = mode === "demo";
      state.approvalRequired = mode === "live";
      state.pending = [];
      log(runtime, "CHIEF", "warn", mode === "live" ? "LIVE mode · bots locked · analysis only" : "DEMO mode · paper trading");
      break;
    }
    case "setAutoSignOff": {
      if (state.mode === "live") throw new Error("live_requires_explicit_order");
      state.autoSignOff = payload.enabled === true;
      state.approvalRequired = !state.autoSignOff;
      log(runtime, "CHIEF", "info", state.autoSignOff ? "CHIEF Auto · no sign-off" : "Approval required");
      break;
    }
    case "armLive": {
      if (state.mode !== "live") throw new Error("live_mode_required");
      if (payload.confirm !== true) throw new Error("arm_confirmation_required");
      if (state.killSwitch) throw new Error("kill_switch");
      state.liveArmed = true;
      log(runtime, "CHIEF", "warn", "Bots en Real: AUTORIZADOS · each order still needs your signature");
      break;
    }
    case "disarmLive": {
      state.liveArmed = false;
      log(runtime, "CHIEF", "warn", "Bots en Real: BLOQUEADOS · analysis only");
      break;
    }
    case "requestLiveSetup": {
      if (state.mode !== "live") throw new Error("live_mode_required");
      const proposed = proposeLiveSetup(runtime);
      if (!proposed) log(runtime, "CHIEF", "info", "No live setup passed NEWS, RUG, and RISK");
      break;
    }
    case "approve": {
      if (state.mode === "live") {
        const gate = liveExecutionDecision({
          mode: "live",
          liveArmed: state.liveArmed,
          explicitApproval: payload.confirm === true,
          watchOnly: !state.wallet || state.wallet.watchOnly,
          killSwitch: state.killSwitch,
        });
        if (!gate.allowed) throw new Error(gate.reason);
      }
      const ticket = state.pending.find((item) => item.id === payload.id);
      if (!ticket || ticket.status !== "pending") throw new Error("ticket_missing");
      if (Date.now() > ticket.expiresAt) {
        ticket.status = "expired";
        throw new Error("ticket_expired");
      }
      const token = runtime.books.find((book) => book.token.mint === ticket.mint)?.token;
      if (!token) throw new Error("token_missing");
      state.pending = state.pending.filter((item) => item.id !== ticket.id);
      fillTicket(runtime, ticket, token);
      break;
    }
    case "reject": {
      const ticket = state.pending.find((item) => item.id === payload.id);
      if (ticket) ticket.status = "rejected";
      state.pending = state.pending.filter((item) => item.id !== payload.id);
      log(runtime, "CHIEF", "info", `Ticket rejected ${String(payload.id ?? "")}`);
      break;
    }
    case "kill": {
      state.killSwitch = true;
      state.liveArmed = false;
      state.circuitBreaker = true;
      state.circuitReason = "kill_switch";
      flattenAll(runtime, "kill_switch");
      log(runtime, "RISK", "veto", "KILL SWITCH · emergency flatten");
      break;
    }
    case "resetCircuit": {
      if (payload.confirm !== true) throw new Error("reset_confirmation_required");
      state.circuitBreaker = false;
      state.circuitReason = "";
      state.killSwitch = false;
      state.cooldownUntil = 0;
      log(runtime, "RISK", "info", "Circuit breaker reset by operator");
      break;
    }
    case "scenario": {
      state.scenarioReplay = payload.enabled !== false;
      runtime.scenarioStep = 0;
      log(runtime, "DESK", "warn", state.scenarioReplay ? "Scenario replay armed" : "Scenario replay stopped");
      break;
    }
    case "locale": {
      state.locale = payload.locale === "en" ? "en" : "es";
      break;
    }
    case "theme": {
      state.theme = payload.theme === "dark" ? "dark" : "light";
      break;
    }
    case "rpc": {
      const url = String(payload.rpcUrl ?? "");
      assertPublicRpcUrl(url);
      state.rpcUrl = url;
      log(runtime, "DESK", "info", "RPC endpoint updated");
      break;
    }
    case "wallet": {
      const watchOnly = payload.watchOnly === true;
      const publicKey = assertWatchAddress(String(payload.publicKey ?? ""));
      const provider = watchOnly ? "watch" : payload.provider === "solflare" || payload.provider === "backpack" ? payload.provider : "phantom";
      const view = await readWallet(publicKey, state.rpcUrl, state.solPriceUsd, state.limits.gasReserveSol);
      state.wallet = { ...view, watchOnly, provider };
      if (state.mode === "live" && state.wallet && !watchOnly) {
        state.equity = state.wallet.equityUsd;
        state.cashUsd = state.wallet.tradableUsd;
      }
      log(runtime, "DESK", "info", `${watchOnly ? "Watch-only wallet" : "Wallet"} connected ${publicKey.slice(0, 4)}…${publicKey.slice(-4)}`);
      break;
    }
    case "walletDisconnect": {
      state.wallet = null;
      log(runtime, "DESK", "info", "Wallet disconnected");
      break;
    }
    case "connectors": {
      state.connectors.pumpProfile = cleanHandle(String(payload.pumpProfile ?? state.connectors.pumpProfile));
      state.connectors.fomoHandle = cleanHandle(String(payload.fomoHandle ?? state.connectors.fomoHandle));
      state.connectors.fomoClans = cleanClans(String(payload.fomoClans ?? state.connectors.fomoClans));
      log(runtime, "DESK", "info", "Connector profiles updated");
      break;
    }
    case "connectorSecret": {
      const name = String(payload.name ?? "");
      const value = String(payload.value ?? "").trim();
      if (name !== "pumpfomo" && name !== "cryptopanic" && name !== "xBearer" && name !== "jupiter") throw new Error("unknown_secret");
      if (!value || value.length > 200) throw new Error("invalid_secret");
      runtime.secrets[name] = value;
      state.integrations = integrationFlags(runtime);
      runtime.lastFeed = 0;
      log(runtime, "DESK", "info", `${name} connector secret stored in server memory`);
      break;
    }
    case "testConnector": {
      const id = String(payload.id ?? "") as ConnectorId;
      if (!["wallet", "pumpfun", "fomo", "rpc", "news"].includes(id)) throw new Error("unknown_connector");
      runtime.lastProbe = Date.now();
      if (id === "wallet" && state.wallet) {
        const view = await readWallet(state.wallet.publicKey, state.rpcUrl, state.solPriceUsd, state.limits.gasReserveSol);
        state.wallet = { ...view, watchOnly: state.wallet.watchOnly, provider: state.wallet.provider };
      }
      state.connectors.probes[id] = await probeConnector(id, state, {
        pumpfomo: secretOf(runtime, "pumpfomo"),
        cryptopanic: secretOf(runtime, "cryptopanic"),
        xBearer: secretOf(runtime, "xBearer"),
        jupiter: secretOf(runtime, "jupiter"),
      });
      log(runtime, "DESK", state.connectors.probes[id].ok ? "info" : "warn", `Connector ${id} · ${state.connectors.probes[id].note}`);
      break;
    }
    case "close": {
      const position = state.positions.find((item) => item.id === payload.id);
      if (position) {
        const book = runtime.books.find((item) => item.token.mint === position.mint);
        closePosition(runtime, position, position.qty, "manual_close", book?.token.liquidityUsd ?? 1);
      }
      break;
    }
    default:
      throw new Error("unknown_action");
  }
  markEquity(runtime);
  refreshDerived(runtime);
  runtime.dirty = true;
  await persist(runtime);
  return snapshotOf(runtime);
}

function flattenAll(runtime: DeskRuntime, reason: string) {
  for (const position of [...runtime.state.positions]) {
    const book = runtime.books.find((item) => item.token.mint === position.mint);
    closePosition(runtime, position, position.qty, reason, book?.token.liquidityUsd ?? 1);
  }
}

function sanitizeLimits(raw: unknown): RiskLimits {
  const input = (raw ?? {}) as Partial<RiskLimits>;
  const base = cloneLimits(DEFAULT_LIMITS);
  const next = { ...base, ...input, takeProfits: Array.isArray(input.takeProfits) ? input.takeProfits : base.takeProfits };
  next.maxPositionPct = clamp(Number(next.maxPositionPct), 0.1, 35);
  next.maxOpenExposurePct = clamp(Number(next.maxOpenExposurePct), 1, 50);
  next.maxConcurrentPositions = Math.round(clamp(Number(next.maxConcurrentPositions), 1, 8));
  next.hardStopPct = clamp(Number(next.hardStopPct), -40, -1);
  next.minLiquidityUsd = clamp(Number(next.minLiquidityUsd), 1_000, 5_000_000);
  next.maxSlippagePct = clamp(Number(next.maxSlippagePct), 0.1, 5);
  next.minRugScore = clamp(Number(next.minRugScore), 50, 99);
  next.microThresholdUsd = clamp(Number(next.microThresholdUsd), 10, 1_000);
  next.microPositionPct = clamp(Number(next.microPositionPct), 25, 35);
  next.feeToSizeMaxPct = clamp(Number(next.feeToSizeMaxPct), 0.2, 5);
  next.gasReserveSol = clamp(Number(next.gasReserveSol), 0.001, 0.05);
  next.profitSkimPct = clamp(Number(next.profitSkimPct), 0, 90);
  next.compoundBaseFactor = clamp(Number(next.compoundBaseFactor), 0.2, 1);
  next.compoundStepFactor = clamp(Number(next.compoundStepFactor), 0, 0.3);
  next.compoundMilestones = (Array.isArray(next.compoundMilestones) ? next.compoundMilestones : DEFAULT_LIMITS.compoundMilestones)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);
  return next;
}

function secretOf(runtime: DeskRuntime, name: keyof ConnectorSecrets): string | undefined {
  const overlay = runtime.secrets[name]?.trim();
  if (overlay) return overlay;
  if (name === "pumpfomo") return process.env.PUMPFOMO_API_KEY?.trim();
  if (name === "cryptopanic") return process.env.CRYPTOPANIC_API_KEY?.trim();
  if (name === "xBearer") return process.env.X_BEARER_TOKEN?.trim();
  return process.env.JUPITER_API_KEY?.trim();
}

function integrationFlags(runtime: DeskRuntime): DeskSnapshot["integrations"] {
  return {
    pumpfomo: Boolean(secretOf(runtime, "pumpfomo")),
    jupiter: Boolean(secretOf(runtime, "jupiter")),
    helius: Boolean(process.env.SOLANA_RPC_URL),
    cryptopanic: Boolean(secretOf(runtime, "cryptopanic")),
    xBearer: Boolean(secretOf(runtime, "xBearer")),
  };
}

function workingEquity(state: DeskSnapshot): number {
  const marked = state.positions.reduce((sum, position) => sum + position.qty * position.markPrice, 0);
  return state.cashUsd + marked;
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

async function readWallet(publicKey: string, rpcUrl: string, solPriceUsd: number, gasReserveSol: number): Promise<WalletView> {
  const key = new PublicKey(publicKey);
  const rpc = assertPublicRpcUrl(rpcUrl).toString();
  const connection = new Connection(rpc, "confirmed");
  const lamports = await connection.getBalance(key);
  const sol = lamports / 1e9;
  let usdc = 0;
  try {
    const accounts = await connection.getParsedTokenAccountsByOwner(key, { mint: new PublicKey(USDC_MINT) });
    usdc = accounts.value.reduce((sum, account) => {
      const amount = account.account.data.parsed?.info?.tokenAmount?.uiAmount;
      return sum + (typeof amount === "number" ? amount : 0);
    }, 0);
  } catch {
    usdc = 0;
  }
  const equityUsd = sol * solPriceUsd + usdc;
  const split = splitBalance(equityUsd, gasReserveSol, solPriceUsd);
  return {
    publicKey,
    sol,
    usdc,
    solPriceUsd,
    equityUsd,
    gasReserveSol,
    gasReserveUsd: split.reserveUsd,
    tradableUsd: split.tradableUsd,
    watchOnly: false,
    provider: "phantom",
  };
}

export function journalCsv(snapshot: DeskSnapshot): string {
  const header = "ts,agent,level,message";
  const rows = snapshot.logs.map((line) =>
    [new Date(line.ts).toISOString(), line.agent, line.level, `"${line.message.replaceAll('"', '""')}"`].join(","),
  );
  const fills = snapshot.history.map((fill) =>
    [new Date(fill.ts).toISOString(), "FILL", fill.side, `"${fill.symbol} ${fill.reason} pnl ${fill.pnlUsd.toFixed(2)}"`].join(","),
  );
  return [header, ...rows, ...fills].join("\n");
}

