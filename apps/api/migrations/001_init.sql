create extension if not exists pg_trgm;

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  name text not null,
  role text not null default 'user' check (role in ('user','admin')),
  is_member boolean not null default false,
  ref_code text not null unique,
  created_at timestamptz not null default now()
);
create table login_codes (
  email text primary key,
  code_hash bytea not null,
  attempts int not null default 0,
  expires_at timestamptz not null
);
create table sessions (
  token_hash bytea primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create index on sessions (user_id);
create index on sessions (expires_at);

create table brands (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references users,
  slug text not null unique,
  name text not null,
  tagline text not null,
  story text not null default '',
  category text not null,
  palette int not null default 0,
  website_url text not null,
  status text not null default 'review' check (status in ('review','approved','suspended')),
  secret_enc bytea,
  created_at timestamptz not null default now()
);
create index brands_search on brands using gin ((name || ' ' || tagline) gin_trgm_ops);

create table offers (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands,
  title text not null,
  details text not null default '',
  landing_url text not null,
  coupon text,
  public_bps int not null check (public_bps > 0),
  member_bps int not null,
  sharer_bps int not null default 0 check (sharer_bps >= 0),
  platform_bps int not null check (platform_bps >= 0),
  order_cap_paise bigint not null check (order_cap_paise > 0),
  hold_days int not null check (hold_days between 0 and 90),
  budget_paise bigint not null check (budget_paise > 0),
  spent_paise bigint not null default 0,
  status text not null default 'review' check (status in ('review','live','paused','rejected')),
  score int not null default 0,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  check (member_bps >= public_bps),
  check (member_bps + sharer_bps + platform_bps <= 9000)
);
create index offers_feed on offers (score desc, id desc) where status = 'live';
create index on offers (brand_id);

-- Terms are copied onto the click, so changing an offer never changes a promise already made.
create table clicks (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references offers,
  brand_id uuid not null references brands,
  user_id uuid references users,
  sharer_id uuid references users,
  user_bps int not null,
  sharer_bps int not null,
  platform_bps int not null,
  order_cap_paise bigint not null,
  hold_days int not null,
  created_at timestamptz not null default now()
);
create index on clicks (offer_id, created_at);
create index on clicks (brand_id, created_at);

create table conversions (
  id uuid primary key default gen_random_uuid(),
  click_id uuid not null references clicks,
  brand_id uuid not null references brands,
  offer_id uuid not null references offers,
  external_id text not null,
  user_id uuid references users,
  sharer_id uuid references users,
  amount_paise bigint not null check (amount_paise > 0),
  cashback_paise bigint not null,
  sharer_paise bigint not null,
  platform_paise bigint not null,
  status text not null default 'pending' check (status in ('pending','confirmed','reversed')),
  confirm_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (brand_id, external_id)
);
create index conversions_due on conversions (confirm_at) where status = 'pending';
create index on conversions (user_id, created_at desc);
create index on conversions (sharer_id, created_at desc) where sharer_id is not null;
create index on conversions (brand_id, created_at);
create index on conversions (offer_id, created_at);

create table payouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users,
  idempotency_key text not null,
  amount_paise bigint not null check (amount_paise > 0),
  upi text not null,
  status text not null default 'requested' check (status in ('requested','paid','failed')),
  reference text,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  unique (user_id, idempotency_key)
);
create index on payouts (created_at) where status = 'requested';

-- Double-entry ledger. A positive balance is money we owe the holder.
-- 'external' is the outside world (bank). Every journal sums to zero.
create table accounts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('user_pending','user_available','brand_funds','platform_pending','platform_revenue','payout_clearing','external')),
  owner_id uuid,
  -- Cached for user and brand accounts only. Shared accounts would be a hot row, so theirs is summed from entries.
  balance_paise bigint not null default 0,
  unique nulls not distinct (kind, owner_id),
  -- Brands may go briefly negative (an order after funds ran out). Users never can.
  check (kind not in ('user_pending','user_available') or balance_paise >= 0)
);
create table journals (
  id bigint generated always as identity primary key,
  ref text not null unique,
  created_at timestamptz not null default now()
);
create table entries (
  id bigint generated always as identity primary key,
  journal_id bigint not null references journals,
  account_id bigint not null references accounts,
  amount_paise bigint not null check (amount_paise <> 0)
);
create index on entries (account_id, id);
create index on entries (journal_id);

create function journal_balances() returns trigger language plpgsql as $$
begin
  if (select sum(amount_paise) from entries where journal_id = new.journal_id) <> 0 then
    raise exception 'journal % does not balance', new.journal_id;
  end if;
  return null;
end $$;
create constraint trigger entries_balance after insert on entries
  deferrable initially deferred for each row execute function journal_balances();

create function append_only() returns trigger language plpgsql as $$
begin raise exception '% is append-only', tg_table_name; end $$;
create trigger entries_append_only before update or delete on entries for each row execute function append_only();
create trigger journals_append_only before update or delete on journals for each row execute function append_only();

create table audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid not null references users,
  action text not null,
  target text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
