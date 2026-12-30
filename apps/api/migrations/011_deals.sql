-- Deals that our Telegram bot reads in channels it was added to, or that the team pastes in. Nothing is public until the team approves it.
create table deal_channels (
  id uuid primary key default gen_random_uuid(),
  chat_id bigint not null unique,
  title text not null,
  username text,
  -- Anyone can add a bot to a channel, so each one waits until the team turns it on. "gone": the bot was removed.
  status text not null default 'waiting' check (status in ('waiting','on','off','gone')),
  created_at timestamptz not null default now(),
  last_post_at timestamptz
);
create table deals (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid references deal_channels(id),
  message_id bigint,
  body text not null,
  source_url text not null,
  title text not null,
  url text not null,
  host text not null,
  -- Whether we have followed the link to see where it really goes.
  link text not null default 'new' check (link in ('new','ok','unknown')),
  price_paise bigint check (price_paise > 0),
  was_paise bigint check (was_paise > price_paise),
  code text,
  status text not null default 'review' check (status in ('review','live','rejected','ended')),
  rev int not null default 1,
  posted_at timestamptz not null default now(),
  edited_at timestamptz,
  approved_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  unique (channel_id, message_id),
  check ((channel_id is null) = (message_id is null)),
  check (status <> 'live' or (ends_at is not null and approved_at is not null))
);
create index deals_live on deals (approved_at desc) where status = 'live';
create index deals_review on deals (posted_at desc) where status = 'review';
