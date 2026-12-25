-- ---------- Founders adding money online ----------
create table topups (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands, user_id uuid not null references users,
  amount_paise bigint not null check (amount_paise > 0),
  status text not null default 'open' check (status in ('open','paid','closed')),
  link_id text unique, payment_id text unique,
  fee_paise bigint not null default 0, returned_paise bigint not null default 0, -- returned: refunds and lost disputes
  next_check_at timestamptz not null default now() + interval '3 minutes',
  created_at timestamptz not null default now(), paid_at timestamptz
);
create index on topups (brand_id, created_at desc);
create index on topups (next_check_at) where status = 'open';

-- ---------- Withdrawals that send themselves ----------
-- While a withdrawal is 'requested': review = a person decides, queued = waiting to be sent, sent = with the payment company, stuck = a person must look.
alter table payouts add column stage text not null default 'review' check (stage in ('review','queued','sent','stuck')),
  add column flags text[] not null default '{}', add column provider_id text unique, add column attempts int not null default 0,
  add column first_sent_at timestamptz, add column next_at timestamptz not null default now(), add column problem text,
  add column fee_paise bigint not null default 0, add column settled_by text check (settled_by in ('team','provider'));
update payouts set settled_by = 'team' where status <> 'requested';
create index on payouts (next_at) where status = 'requested' and stage in ('queued','sent');
create index on payouts (lower(upi));

-- ---------- Running it ----------
create table settings (key text primary key, value jsonb not null);
create table alerts (
  key text primary key, title text not null, detail text not null default '', times int not null default 1,
  first_at timestamptz not null default now(), last_at timestamptz not null default now(), sent_at timestamptz, resolved_at timestamptz
);
create table heartbeats (name text primary key, at timestamptz not null default now());

-- ---------- More than one campus ----------
create table campuses (id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null, city text not null, created_at timestamptz not null default now());
create table campus_domains (domain text primary key check (domain = lower(domain)), campus_id uuid not null references campuses);
alter table users add column campus_id uuid references campuses;
alter table brands add column campus_id uuid references campuses;
create index on brands (campus_id) where campus_id is not null;
create index on users (campus_id) where campus_id is not null;

-- ---------- Sponsored places ----------
create extension if not exists btree_gist;
create table promotions (
  id uuid primary key default gen_random_uuid(), offer_id uuid not null references offers,
  days int not null check (days between 1 and 30), amount_paise bigint not null check (amount_paise > 0),
  starts_at timestamptz not null default now(), ends_at timestamptz not null,
  exclude using gist (offer_id with =, tstzrange(starts_at, ends_at) with &&)
);
create index on promotions (ends_at);
