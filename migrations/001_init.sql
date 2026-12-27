create table if not exists desk_snapshots (
  owner text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists journal_entries (
  id text primary key,
  owner text not null,
  ts timestamptz not null default now(),
  agent text not null,
  action text not null,
  detail text not null,
  payload jsonb
);

create index if not exists journal_owner_ts on journal_entries (owner, ts desc);
