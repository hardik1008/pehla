-- Stores don't promise to send messages in order. A refund or cancellation that arrives before its order waits here.
create table early_returns (
  brand_id uuid not null references brands, order_ref text not null, refund_id text not null default '', -- empty for a cancellation
  amount_paise bigint, so_far boolean not null default false, at timestamptz,
  created_at timestamptz not null default now(), primary key (brand_id, order_ref, refund_id)
);
create index on early_returns (created_at);
create index on conversions (click_id);
-- The team's overview and review list stay quick when there are millions of rows.
create index on conversions (created_at) include (user_id, status, amount_paise, refunded_paise);
create index on reviews (created_at desc);
