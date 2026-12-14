-- Server-clock voice metering. Additive only.

alter table voice_sessions add column if not exists last_billed_at timestamptz;
alter table voice_sessions add column if not exists last_tick_at timestamptz;
alter table voice_sessions add column if not exists last_tick_index integer not null default 0;

update voice_sessions
set last_billed_at = coalesce(last_billed_at, started_at),
    last_tick_at = coalesce(last_tick_at, started_at)
where last_billed_at is null or last_tick_at is null;
