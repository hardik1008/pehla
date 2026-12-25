create extension if not exists btree_gist;

-- Transactional outbox: an event is saved in the same transaction as the change it describes,
-- so it exists if and only if the change happened. Each consumer has its own delivery and retries.
create table events (
  id bigint generated always as identity primary key,
  dedupe_key text not null unique,
  type text not null,
  user_id uuid not null references users,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index on events (created_at);
create table deliveries (
  event_id bigint not null references events on delete cascade,
  consumer text not null,
  status text not null default 'waiting' check (status in ('waiting','done','dead')),
  attempts int not null default 0,
  next_at timestamptz not null default now(),
  last_error text,
  primary key (event_id, consumer)
);
create index deliveries_waiting on deliveries (consumer, next_at) where status = 'waiting';
create index deliveries_dead on deliveries (event_id) where status = 'dead';
create table notifications (
  event_id bigint primary key,
  user_id uuid not null references users,
  title text not null,
  body text not null,
  href text not null,
  read_at timestamptz,
  created_at timestamptz not null
);
create index on notifications (user_id, created_at desc);

create table drops (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references offers,
  user_bps int not null check (user_bps > 0),
  slots int not null check (slots between 5 and 1000),
  taken int not null default 0,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'review' check (status in ('review','approved','rejected','cancelled')),
  announced_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- The promise "first N buyers" is enforced here, whatever the code above does.
  check (taken between 0 and slots),
  exclude using gist (offer_id with =, tstzrange(starts_at, ends_at) with &&) where (status in ('review','approved'))
);
create index on drops (starts_at) where status = 'approved';
create table claims (
  id uuid primary key default gen_random_uuid(),
  drop_id uuid not null references drops,
  user_id uuid not null references users,
  status text not null default 'released' check (status in ('held','ordered','released')),
  attempts int not null default 0,
  expires_at timestamptz,
  unique (drop_id, user_id)
);
create index claims_expiring on claims (expires_at) where status = 'held';
create index on claims (user_id);
create table drop_reminders (
  drop_id uuid not null references drops,
  user_id uuid not null references users,
  primary key (drop_id, user_id)
);
alter table clicks add column claim_id uuid references claims, add column base_user_bps int;
alter table conversions add column claim_id uuid references claims;
-- One drop place buys one order.
create unique index on conversions (claim_id) where claim_id is not null;
