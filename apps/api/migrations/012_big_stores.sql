-- Every store has one rule for what shoppers get. Flipkart allows points but not cash, and Amazon allows neither.
alter table brands add column reward text not null default 'cash' check (reward in ('cash','points','none')),
  add column in_app boolean not null default true, -- some stores don't allow their links in a mobile app
  add constraint brands_reward_partner check (kind = 'partner' or (reward = 'cash' and in_app));
-- Copied onto the visit and the order, like the rates, so changing a store never changes a promise already made.
alter table clicks add column reward text not null default 'cash' check (reward in ('cash','points','none'));
alter table conversions add column reward text not null default 'cash' check (reward in ('cash','points','none'));
alter table offers drop constraint offers_public_bps_check, add constraint offers_public_bps_check check (public_bps >= 0);

-- "tag": a partner programme that only needs our ID in the link and reports sales in its own dashboard.
alter table connections drop constraint connections_method_check, add constraint connections_method_check check (method in ('api','shopify','woocommerce','network','manual','tag'));

-- Points are kept in accounts of their own, so they can never be withdrawn as money. A point is worth a rupee on a gift card.
alter table accounts drop constraint accounts_kind_check, add constraint accounts_kind_check
    check (kind in ('user_pending','user_available','points_pending','points_available','brand_funds','platform_pending','platform_revenue','payout_clearing','gift_clearing','external')),
  add constraint accounts_points_check check (kind not in ('points_pending','points_available') or balance_paise >= 0);
create table gift_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users,
  idempotency_key text not null,
  shop text not null,
  amount_paise bigint not null check (amount_paise > 0 and amount_paise % 10000 = 0),
  status text not null default 'requested' check (status in ('requested','sent','failed')),
  code_enc bytea,
  note text,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  unique (user_id, idempotency_key)
);
create index on gift_cards (created_at) where status = 'requested';
