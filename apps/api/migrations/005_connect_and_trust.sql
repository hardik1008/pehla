-- ---------- Connecting a brand's store ----------
alter table brands
  add column kind text not null default 'startup' check (kind in ('startup','partner')), -- partners are bigger stores reached through an affiliate network
  alter column owner_id drop not null,
  add check (kind = 'partner' or owner_id is not null),
  add column credit_paise bigint not null default 0 check (credit_paise >= 0), -- how far a partner may go below zero before it pays us
  add column photos text[] not null default '{}' check (cardinality(photos) <= 6),
  add column customers int not null default 0,
  add column rating_sum int not null default 0, add column rating_count int not null default 0,
  add column show_traction boolean not null default false;

create table connections (
  brand_id uuid primary key references brands,
  method text not null check (method in ('api','shopify','woocommerce','network','manual')),
  -- setup: not certified. live: certified and healthy. failing: was live, now hidden from shoppers until it recovers.
  status text not null default 'setup' check (status in ('setup','live','failing')),
  settings jsonb not null default '{}',
  test_click uuid,
  checks jsonb not null default '{}',   -- what certification has seen so far
  certified_at timestamptz,
  fail_streak int not null default 0,
  problem text,
  problem_kind text check (problem_kind in ('link','silent')),
  last_order_at timestamptz,
  next_check_at timestamptz not null default now(),
  check (status = 'setup' or certified_at is not null)
);
create index on connections (next_check_at) where status <> 'setup';
-- Stores that already report orders keep working.
insert into connections (brand_id, method, status, certified_at, last_order_at)
  select b.id, 'api', 'live', now(), (select max(created_at) from conversions v where v.brand_id = b.id) from brands b where secret_enc is not null;

-- Every message a store sends us, with what we did about it. Never holds buyer details.
create table inbound (
  id bigint generated always as identity primary key,
  brand_id uuid not null references brands,
  source text not null, outcome text not null check (outcome in ('recorded','repeat','returned','test','ignored','rejected')),
  order_ref text, reason text,
  created_at timestamptz not null default now()
);
create index on inbound (brand_id, id desc);
create index on inbound (created_at);

alter table clicks alter column offer_id drop not null, add column is_test boolean not null default false, add check (offer_id is not null or is_test), add column code text unique;
create index on clicks (user_id, created_at desc) where user_id is not null and not is_test;

-- Part returns: what was refunded, and the rate the order actually earned.
alter table conversions add column user_bps int, add column refunded_paise bigint not null default 0 check (refunded_paise >= 0 and refunded_paise <= amount_paise), add column source text not null default 'api';
update conversions v set user_bps = case when k.claim_id is not null and v.claim_id is null then k.base_user_bps else k.user_bps end from clicks k where k.id = v.click_id;
alter table conversions alter column user_bps set not null;
create table refunds (brand_id uuid not null references brands, refund_id text not null, conversion_id uuid not null references conversions, amount_paise bigint not null check (amount_paise > 0), created_at timestamptz not null default now(), primary key (brand_id, refund_id));

-- ---------- Trust ----------
create table customers (brand_id uuid not null references brands, user_id uuid not null references users, number int not null check (number > 0), created_at timestamptz not null default now(), primary key (brand_id, user_id), unique (brand_id, number));
insert into customers (brand_id, user_id, number, created_at)
  select brand_id, user_id, row_number() over (partition by brand_id order by min(created_at), user_id), min(created_at) from conversions where user_id is not null group by brand_id, user_id;
update brands b set customers = (select count(*) from customers c where c.brand_id = b.id);
create index on customers (user_id);

create table missing_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users, brand_id uuid not null references brands, click_id uuid not null references clicks,
  order_ref text not null, amount_paise bigint not null check (amount_paise > 0),
  status text not null default 'open' check (status in ('open','approved','declined','escalated','closed')),
  auto boolean not null default false,
  reason text,
  decide_by timestamptz not null,
  created_at timestamptz not null default now(), decided_at timestamptz
);
create unique index on missing_orders (click_id) where status in ('open','escalated');
create unique index on missing_orders (brand_id, order_ref) where status <> 'declined' and status <> 'closed';
create index on missing_orders (decide_by) where status = 'open';
create index on missing_orders (user_id, created_at desc);
create index on missing_orders (brand_id, created_at desc);

create table saves (user_id uuid not null references users, brand_id uuid not null references brands, created_at timestamptz not null default now(), primary key (user_id, brand_id));
create index on saves (brand_id);
create table reviews (
  id uuid primary key default gen_random_uuid(), brand_id uuid not null references brands, user_id uuid not null references users,
  rating int not null check (rating between 1 and 5), body text not null default '', reply text, hidden boolean not null default false,
  created_at timestamptz not null default now(), unique (brand_id, user_id)
);
create index on reviews (brand_id, created_at desc) where not hidden;
create table images (id text primary key, brand_id uuid not null references brands, small bytea not null, large bytea not null, created_at timestamptz not null default now());

-- Deleting an account removes who someone is, and keeps the money records the law needs.
alter table users add column deleted_at timestamptz;
do $$ declare n text; begin
  select conname into n from pg_constraint where conrelid = 'users'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ 'email IS NOT NULL';
  execute format('alter table users drop constraint %I', n);
end $$;
alter table users add constraint users_reachable check (email is not null or phone is not null or deleted_at is not null);
