export type AgentId =
  | "CHIEF"
  | "SCOUT"
  | "RUG"
  | "WHALE"
  | "SNIPER"
  | "RISK"
  | "EXIT"
  | "SHILL"
  | "SIGNAL"
  | "JOURNAL"
  | "CASHFLOW"
  | "COMPOUND"
  | "NEWS";

export type DeskMode = "demo" | "live";
export type Locale = "es" | "en";
export type Theme = "light" | "dark";
export type Side = "buy" | "sell";
export type Vote = "BUY" | "SELL" | "HOLD" | "PASS" | "BLOCK" | "VETO";

export interface TakeProfitStage {
  pct: number;
  sellPct: number;
}

export interface RiskLimits {
  maxPositionPct: number;
  maxOpenExposurePct: number;
  maxConcurrentPositions: number;
  hardStopPct: number;
  trailActivatePct: number;
  trailDistancePct: number;
  takeProfits: TakeProfitStage[];
  maxDailyDrawdownPct: number;
  maxWeeklyDrawdownPct: number;
  consecutiveLossLimit: number;
  cooldownMinutes: number;
  tokenCooldownMinutes: number;
  minLiquidityUsd: number;
  maxSlippagePct: number;
  maxTop10Pct: number;
  maxDevPct: number;
  minRugScore: number;
  requireMintRevoked: boolean;
  requireFreezeRevoked: boolean;
  requirePreTradeSim: boolean;
  microThresholdUsd: number;
  microPositionPct: number;
  microHardStopPct: number;
  microDailyDrawdownPct: number;
  microConsecutiveLossLimit: number;
  microMinRugScore: number;
  feeToSizeMaxPct: number;
  gasReserveSol: number;
  breakEvenTriggerPct: number;
  breakEvenLockPct: number;
  microPartialLockPct: number;
  microTrailDistancePct: number;
  priorityFeeSol: number;
  microPriorityFeeSol: number;
  profitSkimPct: number;
  compoundBaseFactor: number;
  compoundStepFactor: number;
  compoundMilestones: number[];
}

export interface TokenMarket {
  mint: string;
  symbol: string;
  name: string;
  source: "pumpfun" | "fomo" | "sim" | "dex";
  venue: "pump" | "pump-amm" | "raydium" | "jupiter";
  priceUsd: number;
  priceSol: number;
  liquidityUsd: number;
  volumeUsd: number;
  changePct: number;
  top10Pct: number;
  devPct: number;
  mintAuthority: boolean;
  freezeAuthority: boolean;
  rugScore: number;
  whaleScore: number;
  shillScore: number;
  signalScore: number;
  buySellImbalance: number;
  bondingProgress: number;
  graduated: boolean;
  redFlags: string[];
}

export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface BookLevel {
  price: number;
  size: number;
}

export interface TapeTrade {
  id: string;
  ts: number;
  side: Side;
  price: number;
  size: number;
  mint: string;
}

export interface Position {
  id: string;
  mint: string;
  symbol: string;
  qty: number;
  entryPrice: number;
  costUsd: number;
  markPrice: number;
  peakPrice: number;
  stopPrice: number;
  trailActive: boolean;
  breakEvenArmed: boolean;
  tpFilled: number[];
  openedAt: number;
  mode: DeskMode;
}

export interface Fill {
  id: string;
  ts: number;
  mint: string;
  symbol: string;
  side: Side;
  qty: number;
  price: number;
  notionalUsd: number;
  feeUsd: number;
  slippagePct: number;
  pnlUsd: number;
  reason: string;
  mode: DeskMode;
}

export interface Ticket {
  id: string;
  createdAt: number;
  expiresAt: number;
  mint: string;
  symbol: string;
  side: Side;
  notionalUsd: number;
  qty: number;
  limitPrice: number;
  slippagePct: number;
  pool?: string;
  stopPrice: number;
  riskPass: boolean;
  vetoes: string[];
  status: "pending" | "approved" | "rejected" | "expired" | "filled";
  mode: DeskMode;
  feeUsd: number;
  newsRegime: string;
  newsNote: string;
  rugScore: number;
  riskSummary: string;
  pipeline: string;
}

export interface AgentDecision {
  agent: AgentId;
  vote: Vote;
  summary: string;
  detail: string;
  ts: number;
}

export interface AgentState {
  id: AgentId;
  status: "online" | "busy" | "veto" | "idle";
  lastAction: string;
  rules: string[];
  skills: string[];
  params: Record<string, string | number | boolean>;
  decisions: AgentDecision[];
}

export interface LogLine {
  id: string;
  ts: number;
  agent: AgentId | "DESK";
  level: "info" | "warn" | "veto" | "fill";
  message: string;
}

export interface WalletView {
  publicKey: string;
  sol: number;
  usdc: number;
  solPriceUsd: number;
  equityUsd: number;
  gasReserveSol: number;
  gasReserveUsd: number;
  tradableUsd: number;
  watchOnly: boolean;
  provider: "phantom" | "solflare" | "backpack" | "watch";
}

export interface FeedStatus {
  dexscreener: "live" | "fallback" | "idle";
  pumpportal: "live" | "fallback" | "idle";
  fomo: "live" | "sample" | "idle";
  simulator: boolean;
  note: string;
}

export interface DeskSnapshot {
  mode: DeskMode;
  liveConfirmed: boolean;
  liveArmed: boolean;
  locale: Locale;
  theme: Theme;
  equity: number;
  cashUsd: number;
  startingEquity: number;
  netPnl: number;
  roiPct: number;
  stack: number;
  scanned: number;
  hardStopPct: number;
  microGuard: boolean;
  riskVetoEnabled: boolean;
  circuitBreaker: boolean;
  circuitReason: string;
  killSwitch: boolean;
  approvalRequired: boolean;
  autoSignOff: boolean;
  agentsOnline: number;
  selectedMint: string;
  pairLabel: string;
  solPriceUsd: number;
  candles: Candle[];
  emaFast: number[];
  emaSlow: number[];
  book: { bids: BookLevel[]; asks: BookLevel[] };
  trades: TapeTrade[];
  logs: LogLine[];
  positions: Position[];
  history: Fill[];
  pending: Ticket[];
  limits: RiskLimits;
  effective: RiskLimits;
  agents: AgentState[];
  equityCurve: number[];
  wallet: WalletView | null;
  feed: FeedStatus;
  scenarioReplay: boolean;
  watchlist: TokenMarket[];
  scanning: boolean;
  dayStartEquity: number;
  weekStartEquity: number;
  consecutiveLosses: number;
  cooldownUntil: number;
  rpcUrl: string;
  integrations: {
    pumpfomo: boolean;
    jupiter: boolean;
    helius: boolean;
    cryptopanic: boolean;
    xBearer: boolean;
  };
  connectors: import("./connectors").ConnectorsState;
  vaultUsd: number;
  cashflow: import("./cashflow").CashFlowState;
  compound: import("./compound").CompoundState;
  news: import("./news").NewsBrief;
}
