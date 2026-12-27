import { sql } from "./db";
import type { DeskSnapshot, LogLine } from "./types";

export async function loadSnapshot(owner: string): Promise<DeskSnapshot | null> {
  const rows = await sql<{ payload: DeskSnapshot | string }>(
    "select payload from desk_snapshots where owner = $1",
    [owner],
  );
  const payload = rows[0]?.payload;
  if (!payload) return null;
  return typeof payload === "string" ? (JSON.parse(payload) as DeskSnapshot) : payload;
}

export async function saveSnapshot(owner: string, snapshot: DeskSnapshot): Promise<void> {
  await sql(
    `insert into desk_snapshots (owner, payload, updated_at)
     values ($1, $2::jsonb, now())
     on conflict (owner) do update set payload = excluded.payload, updated_at = now()`,
    [owner, JSON.stringify(persistable(snapshot))],
  );
}

export async function appendJournal(owner: string, line: LogLine): Promise<void> {
  await sql(
    `insert into journal_entries (id, owner, ts, agent, action, detail, payload)
     values ($1, $2, to_timestamp($3 / 1000.0), $4, $5, $6, $7::jsonb)
     on conflict (id) do nothing`,
    [line.id, owner, line.ts, line.agent, line.level, line.message, JSON.stringify(line)],
  );
}

export async function readJournal(owner: string, limit = 500): Promise<LogLine[]> {
  const rows = await sql<{ payload: LogLine | string }>(
    "select payload from journal_entries where owner = $1 order by ts desc limit $2",
    [owner, limit],
  );
  return rows.map((row) => (typeof row.payload === "string" ? (JSON.parse(row.payload) as LogLine) : row.payload));
}

function persistable(snapshot: DeskSnapshot): DeskSnapshot {
  return {
    ...snapshot,
    candles: snapshot.candles.slice(-120),
    trades: snapshot.trades.slice(0, 40),
    logs: snapshot.logs.slice(0, 80),
    equityCurve: snapshot.equityCurve.slice(-180),
  };
}
