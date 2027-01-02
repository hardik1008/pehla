-- Money safety. Only adds: no row is changed or removed.

-- Why a startup was suspended, and since when. Its owner is told the reason.
alter table brands add column status_reason text check (length(status_reason) <= 300), add column status_at timestamptz;

-- "update" and "delete" were already refused. Emptying a whole table wasn't.
create trigger entries_no_truncate before truncate on entries for each statement execute function append_only();
create trigger journals_no_truncate before truncate on journals for each statement execute function append_only();
create trigger audit_log_no_truncate before truncate on audit_log for each statement execute function append_only();
create trigger brand_activity_no_truncate before truncate on brand_activity for each statement execute function append_only();
create trigger order_events_no_truncate before truncate on order_events for each statement execute function append_only();

-- A large payment one person on the team entered, waiting for a second person to agree.
create table approvals (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('brand.fund','payout.settle','takeout.settle')),
  target uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  data jsonb not null,
  status text not null default 'waiting' check (status in ('waiting','approved','refused')),
  asked_by uuid not null references users, created_at timestamptz not null default now(),
  decided_by uuid references users, decided_at timestamptz,
  check ((status = 'waiting') = (decided_by is null)), check (decided_by <> asked_by)
);
create unique index approvals_one_waiting on approvals (kind, target, (data->>'reference')) where status = 'waiting';

-- A startup takes money it hasn't used back out.
create table takeouts (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands, asked_by uuid not null references users,
  key uuid not null, amount_paise bigint not null check (amount_paise > 0), upi text not null,
  status text not null default 'requested' check (status in ('requested','paid','failed')),
  reference text, created_at timestamptz not null default now(), settled_at timestamptz,
  unique (brand_id, key)
);
create unique index takeouts_one_waiting on takeouts (brand_id) where status = 'requested';
create index on topups (brand_id, paid_at) where status = 'paid';

-- Each day, our books against the payment company's. `problems` lists every difference.
create table bank_days (
  day date primary key, payments int not null, payouts int not null, settled_paise bigint not null default 0,
  problems jsonb not null default '[]', checked_at timestamptz not null default now()
);

-- Who asked for a sign-in code, as a keyed hash of their address. One stranger can't use up someone else's codes.
alter table auth_challenges add column asked_from bytea;
