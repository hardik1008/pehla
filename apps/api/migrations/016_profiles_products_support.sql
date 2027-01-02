-- Profiles, verification, products and support. Only adds: no row is changed or removed.

-- A new name or website waits for our team. Shoppers see the old one until then.
alter table brands add column asked jsonb, add column asked_at timestamptz;

-- What our team checked about a startup. Each item says only what it says; there is no overall "verified".
create table brand_checks (
  brand_id uuid not null references brands,
  item text not null check (item in ('person','product','contact','payee')),
  note text not null default '' check (length(note) <= 300),
  checked_by uuid not null references users, checked_at timestamptz not null default now(),
  primary key (brand_id, item)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands,
  kind text not null default 'product' check (kind in ('product','service')),
  name text not null check (length(name) between 2 and 60),
  about text not null default '' check (length(about) <= 600),
  price_paise bigint check (price_paise > 0), -- empty means "ask for the price"
  photo text, url text check (length(url) <= 500),
  available boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  removed_at timestamptz, hidden_at timestamptz, hidden_reason text check (length(hidden_reason) <= 300)
);
create index on products (brand_id, created_at desc) where removed_at is null;

create table tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users,
  topic text not null check (topic in ('order','withdrawal','account','selling','other')),
  conversion_id uuid references conversions, order_id uuid references orders, payout_id uuid references payouts,
  status text not null default 'open' check (status in ('open','answered','closed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on tickets (user_id, updated_at desc);
create index on tickets (updated_at) where status = 'open';
create table ticket_messages (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references tickets,
  author_id uuid not null references users,
  from_team boolean not null, body text not null check (length(body) <= 2000),
  created_at timestamptz not null default now()
);
create index on ticket_messages (ticket_id, id);

-- Finding an order by its number, for the team.
create index on conversions (external_id);
