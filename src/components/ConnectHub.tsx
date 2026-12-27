"use client";

import { useState, type ReactNode } from "react";
import { connectorPill, type ConnectorId, type ConnectorPill } from "@/lib/connectors";
import { t } from "@/lib/i18n";
import type { DeskSnapshot } from "@/lib/types";

export function ConnectHub({
  desk,
  rpc,
  onRpc,
  onClose,
  onAct,
  onConnect,
  onArm,
}: {
  desk: DeskSnapshot;
  rpc: string;
  onRpc: (value: string) => void;
  onClose: () => void;
  onAct: (action: string, payload?: Record<string, unknown>) => Promise<DeskSnapshot | null>;
  onConnect: (kind: "phantom" | "solflare" | "backpack") => Promise<void>;
  onArm: () => void;
}) {
  const copy = t(desk.locale);
  const [watch, setWatch] = useState("");
  const [pumpProfile, setPumpProfile] = useState(desk.connectors.pumpProfile);
  const [fomoHandle, setFomoHandle] = useState(desk.connectors.fomoHandle);
  const [fomoClans, setFomoClans] = useState(desk.connectors.fomoClans);
  const [secrets, setSecrets] = useState({ pumpfomo: "", cryptopanic: "", xBearer: "" });
  const [busy, setBusy] = useState("");

  async function test(id: ConnectorId) {
    setBusy(id);
    await onAct("testConnector", { id });
    setBusy("");
  }

  return (
    <div className="modal hub-modal">
      <div className="card hub">
        <div className="hub-head">
          <div>
            <h2>{copy.connectAccounts}</h2>
            <p className="muted">{copy.hubNote}</p>
          </div>
          <button className="ghost" onClick={onClose}>{copy.close}</button>
        </div>

        <section className="hub-card">
          <div className="hub-head">
            <h3>{desk.liveArmed ? copy.botsArmed : copy.botsLocked}</h3>
            <span className="muted">{desk.liveArmed ? copy.armWarning : copy.analysisOnly}</span>
          </div>
          <div className="row">
            {desk.liveArmed ? (
              <button className="ghost" onClick={() => void onAct("disarmLive")}>{copy.disarmBots}</button>
            ) : (
              <button className="connect-cta" onClick={onArm}>{copy.armBots}</button>
            )}
            {desk.mode === "live" && <button className="ghost" onClick={() => void onAct("requestLiveSetup")}>{copy.requestSetup}</button>}
          </div>
        </section>

        <section className="hub-card">
          <CardHead title="Solana Wallet" pill={connectorPill(desk, "wallet")} copy={copy} />
          <p className="muted">{copy.walletHint}</p>
          <div className="row">
            <button className="ghost" onClick={() => void onConnect("phantom")}>Phantom</button>
            <button className="ghost" onClick={() => void onConnect("solflare")}>Solflare</button>
            <button className="ghost" onClick={() => void onConnect("backpack")}>Backpack</button>
          </div>
          <div className="row">
            <input value={watch} onChange={(event) => setWatch(event.target.value)} placeholder={copy.watchPlaceholder} aria-label={copy.watchOnly} autoComplete="off" />
            <button className="ghost" onClick={() => void onAct("wallet", { publicKey: watch, watchOnly: true })}>{copy.connectWatch}</button>
          </div>
          {desk.wallet && (
            <div className="metrics">
              <div className="metric"><span>{desk.wallet.watchOnly ? copy.readOnly : desk.wallet.provider}</span><strong>{desk.wallet.publicKey.slice(0, 4)}…{desk.wallet.publicKey.slice(-4)}</strong></div>
              <div className="metric"><span>SOL</span><strong>{desk.wallet.sol.toFixed(4)}</strong></div>
              <div className="metric"><span>USDC</span><strong>{desk.wallet.usdc.toFixed(2)}</strong></div>
              <div className="metric"><span>{copy.equity}</span><strong>{desk.wallet.equityUsd.toFixed(2)}</strong></div>
            </div>
          )}
          <CardActions id="wallet" desk={desk} copy={copy} busy={busy} onTest={test} extra={desk.wallet ? <button className="ghost" onClick={() => void onAct("walletDisconnect")}>{copy.disconnect}</button> : null} />
        </section>

        <section className="hub-card">
          <CardHead title="pump.fun" pill={connectorPill(desk, "pumpfun")} copy={copy} />
          <p className="muted">PumpPortal {desk.feed.pumpportal}. {desk.connectors.pumpProfile ? `@${desk.connectors.pumpProfile}` : copy.disconnected}</p>
          <div className="row">
            <input value={pumpProfile} onChange={(event) => setPumpProfile(event.target.value)} placeholder={copy.pumpProfile} aria-label={copy.pumpProfile} />
            <button className="ghost" onClick={() => void onAct("connectors", { pumpProfile, fomoHandle, fomoClans })}>{copy.saveProfile}</button>
          </div>
          <CardActions id="pumpfun" desk={desk} copy={copy} busy={busy} onTest={test} />
        </section>

        <section className="hub-card">
          <CardHead title="Fomo · fomo.family" pill={connectorPill(desk, "fomo")} copy={copy} />
          <p className="muted">{copy.fomoNote}</p>
          <div className="row">
            <input value={fomoHandle} onChange={(event) => setFomoHandle(event.target.value)} placeholder={copy.fomoHandle} aria-label={copy.fomoHandle} />
            <input value={fomoClans} onChange={(event) => setFomoClans(event.target.value)} placeholder={copy.fomoClans} aria-label={copy.fomoClans} />
          </div>
          <div className="row">
            <button className="ghost" onClick={() => void onAct("connectors", { pumpProfile, fomoHandle, fomoClans })}>{copy.saveProfile}</button>
          </div>
          <SecretRow label="PUMPFOMO_API_KEY" configured={desk.integrations.pumpfomo} value={secrets.pumpfomo} copy={copy} onChange={(value) => setSecrets({ ...secrets, pumpfomo: value })} onSave={() => void onAct("connectorSecret", { name: "pumpfomo", value: secrets.pumpfomo })} />
          <CardActions id="fomo" desk={desk} copy={copy} busy={busy} onTest={test} />
        </section>

        <section className="hub-card">
          <CardHead title={copy.rpc} pill={connectorPill(desk, "rpc")} copy={copy} />
          <p className="muted">{desk.rpcUrl}</p>
          <div className="row">
            <input value={rpc} onChange={(event) => onRpc(event.target.value)} aria-label={copy.rpc} />
            <button className="ghost" onClick={() => void onAct("rpc", { rpcUrl: rpc })}>{copy.apply}</button>
          </div>
          <CardActions id="rpc" desk={desk} copy={copy} busy={busy} onTest={test} />
        </section>

        <section className="hub-card">
          <CardHead title="News / X" pill={connectorPill(desk, "news")} copy={copy} />
          <p className="muted">{desk.news.note}</p>
          <SecretRow label="CRYPTOPANIC_API_KEY" configured={desk.integrations.cryptopanic} value={secrets.cryptopanic} copy={copy} onChange={(value) => setSecrets({ ...secrets, cryptopanic: value })} onSave={() => void onAct("connectorSecret", { name: "cryptopanic", value: secrets.cryptopanic })} />
          <SecretRow label="X_BEARER_TOKEN" configured={desk.integrations.xBearer} value={secrets.xBearer} copy={copy} onChange={(value) => setSecrets({ ...secrets, xBearer: value })} onSave={() => void onAct("connectorSecret", { name: "xBearer", value: secrets.xBearer })} />
          <CardActions id="news" desk={desk} copy={copy} busy={busy} onTest={test} />
        </section>
      </div>
    </div>
  );
}

function CardHead({ title, pill, copy }: { title: string; pill: ConnectorPill; copy: ReturnType<typeof t> }) {
  const label = pill === "connected" ? copy.connected : pill === "readonly" ? copy.readOnly : copy.disconnected;
  return (
    <div className="hub-head">
      <h3>{title}</h3>
      <span className={`pill status-${pill}`}>{label}</span>
    </div>
  );
}

function CardActions({
  id,
  desk,
  copy,
  busy,
  onTest,
  extra,
}: {
  id: ConnectorId;
  desk: DeskSnapshot;
  copy: ReturnType<typeof t>;
  busy: string;
  onTest: (id: ConnectorId) => Promise<void>;
  extra?: ReactNode;
}) {
  const probe = desk.connectors.probes[id];
  return (
    <div>
      <div className="row">
        <button className="ghost" disabled={busy === id} onClick={() => void onTest(id)}>{copy.testConnection}</button>
        {extra}
      </div>
      {probe?.note && <p className={probe.ok ? "up" : "down"}>{probe.note}</p>}
    </div>
  );
}

function SecretRow({
  label,
  configured,
  value,
  copy,
  onChange,
  onSave,
}: {
  label: string;
  configured: boolean;
  value: string;
  copy: ReturnType<typeof t>;
  onChange: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <div className="row">
      <input type="password" value={value} onChange={(event) => onChange(event.target.value)} placeholder={`${label} · ${configured ? copy.configured : copy.missing}`} aria-label={label} autoComplete="off" />
      <button className="ghost" onClick={onSave}>{copy.saveSecret}</button>
    </div>
  );
}
