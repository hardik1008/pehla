-- In-person orders started from a printed QR code. Only adds. Design: docs/ORDERS-DESIGN.md.
-- Cashback is never stored here. It is read from conversions, so the two can't disagree.
alter table clicks add column in_person boolean not null default false;
-- The seller let 72 hours pass, and our team had to decide.
alter table missing_orders add column unanswered boolean not null default false;

create table places (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands,
  name text not null check (length(name) between 2 and 40),
  code text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index places_name on places (brand_id, lower(name));

create table orders (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands,
  place_id uuid not null references places,
  user_id uuid not null references users,
  click_id uuid not null unique references clicks,
  key uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  -- What the seller says it was, until the customer agrees.
  offered_paise bigint check (offered_paise > 0), offered_by uuid references users,
  status text not null default 'waiting' check (status in ('waiting','accepted','declined','cancelled','expired')),
  payment text not null default 'none' check (payment in ('none','claimed','received')),
  handover text not null default 'none' check (handover in ('none','done')),
  method text check (method in ('cash','upi')),
  payment_ref text check (length(payment_ref) <= 40),
  reason text check (length(reason) <= 300),
  expires_at timestamptz not null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, key),
  check ((offered_paise is null) = (offered_by is null)),
  check ((status = 'accepted') = (payment = 'received'))
);
create unique index orders_one_waiting on orders (brand_id, user_id) where status = 'waiting';
-- One payment can't back up two orders.
create unique index orders_payment_ref on orders (brand_id, payment_ref) where payment_ref is not null and status not in ('declined','cancelled');
create index on orders (brand_id, created_at desc);
create index on orders (user_id, created_at desc);
create index on orders (expires_at) where status = 'waiting';

-- Who changed what, and when. Rows are only ever added.
create table order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders,
  actor_id uuid references users,
  what text not null check (what in ('placed','paid','cancelled','expired','amount','agreed','confirmed','declined','reported','approved','refused','refunded','returned')),
  data jsonb,
  created_at timestamptz not null default now()
);
create index on order_events (order_id, id);
create trigger order_events_append_only before update or delete on order_events for each row execute function append_only();
