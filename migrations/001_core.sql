-- TeachHub Speaking AI core schema (additive only).

create table if not exists students (
  id uuid primary key,
  email text not null unique,
  email_verified boolean not null default false,
  password_hash text not null,
  display_name text not null default '',
  balance_seconds integer not null default 0 check (balance_seconds >= 0),
  free_trial_claimed boolean not null default false,
  lesson_bonus_claimed boolean not null default false,
  disabled boolean not null default false,
  privacy_consent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists email_verifications (
  id uuid primary key,
  student_id uuid not null references students(id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  id uuid primary key,
  student_id uuid not null references students(id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists sessions_student_idx on sessions(student_id);

create table if not exists packages (
  id text primary key,
  name text not null,
  price_eur_cents integer not null check (price_eur_cents >= 0),
  minutes integer not null check (minutes > 0),
  validity_days integer,
  featured boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0
);

create table if not exists purchases (
  id uuid primary key,
  student_id uuid not null references students(id),
  package_id text not null references packages(id),
  provider text not null default 'stripe',
  provider_session_id text unique,
  provider_payment_id text unique,
  amount_eur_cents integer not null,
  minutes_credited integer not null,
  status text not null check (status in ('pending', 'paid', 'failed', 'refunded')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists purchases_student_idx on purchases(student_id);

create table if not exists balance_ledger (
  id uuid primary key,
  student_id uuid not null references students(id),
  delta_seconds integer not null,
  reason text not null,
  ref_type text,
  ref_id text,
  actor text not null default 'system',
  created_at timestamptz not null default now(),
  unique (reason, ref_type, ref_id)
);

create index if not exists balance_ledger_student_idx on balance_ledger(student_id);

create table if not exists voice_sessions (
  id uuid primary key,
  student_id uuid not null references students(id),
  mode text not null check (mode in ('free-talk', 'ielts')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  seconds_used integer not null default 0,
  status text not null default 'active' check (status in ('active', 'ended', 'expired')),
  client_secret_expires_at timestamptz
);

create index if not exists voice_sessions_active_idx on voice_sessions(student_id, status);

create table if not exists conversation_summaries (
  id uuid primary key,
  student_id uuid not null references students(id),
  mode text not null,
  summary text not null,
  consented boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists admin_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists admin_audit (
  id uuid primary key,
  action text not null,
  details text not null default '',
  actor text not null default 'admin',
  created_at timestamptz not null default now()
);

insert into packages (id, name, price_eur_cents, minutes, validity_days, featured, active, sort_order)
values
  ('speak-mini', 'Speak Mini', 500, 15, null, false, true, 1),
  ('speak-plus', 'Speak Plus', 1000, 30, null, true, true, 2),
  ('speak-weekly', 'Speak Weekly', 1600, 60, 7, false, true, 3)
on conflict (id) do nothing;

insert into admin_settings (key, value) values
  ('payments_live', 'false'),
  ('global_xai_spend_cap_usd', '5'),
  ('lesson_booking_url', 'https://yourteachhub.com'),
  ('privacy_policy_url', '')
on conflict (key) do nothing;
