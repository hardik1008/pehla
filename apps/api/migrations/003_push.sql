-- One row per browser or phone that agreed to notifications.
create table devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users,
  kind text not null check (kind in ('web','expo')),
  token text not null unique,          -- push endpoint (web) or Expo push token
  keys jsonb,                          -- web only: the browser's encryption keys
  seen_at timestamptz not null default now()
);
create index on devices (user_id);
create table push_muted (
  user_id uuid not null references users,
  topic text not null,
  primary key (user_id, topic)
);
-- One delivery per device, so a retry for one phone never repeats on another.
create table push_deliveries (
  event_id bigint not null references events on delete cascade,
  device_id uuid not null references devices on delete cascade,
  status text not null default 'waiting' check (status in ('waiting','sent','skipped','dead')),
  attempts int not null default 0,
  next_at timestamptz not null default now(),
  ticket text,                         -- Expo's id, used to ask later whether the phone got it
  last_error text,
  primary key (event_id, device_id)
);
create index push_waiting on push_deliveries (next_at) where status = 'waiting';
create index push_tickets on push_deliveries (next_at) where ticket is not null;
create index on push_deliveries (device_id);
