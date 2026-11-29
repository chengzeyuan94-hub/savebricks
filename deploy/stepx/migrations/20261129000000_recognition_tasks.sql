-- Recognition gateway tasks: one row per photo (by SHA-256), whichever backend recognised it.
-- Only the edge function (service role) reads and writes it. No schema prefix (platform rule).
create table if not exists recognition_tasks (
  id text primary key,
  sha256 text not null,
  backend text not null check (backend in ('local', 'lego')),
  upstream_id text not null,
  status text not null,
  width integer not null,
  height integer not null,
  recognition jsonb,
  code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists recognition_tasks_sha256 on recognition_tasks (sha256, created_at desc);
create index if not exists recognition_tasks_backend_day on recognition_tasks (backend, created_at);
alter table recognition_tasks enable row level security;

-- Small key/value settings, e.g. the https address the home computer registered (local_url).
create table if not exists recognition_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table recognition_settings enable row level security;

-- Created by the first proxy version; kept so the existing lego-moc user ID (and its earlier scans) stays in use.
create table if not exists lego_proxy_state (
  id integer primary key,
  user_id text not null
);
alter table lego_proxy_state enable row level security;
