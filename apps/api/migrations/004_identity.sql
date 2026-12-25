alter table users alter column email drop not null, add column phone text unique check (phone ~ '^\+91[6-9][0-9]{9}$'),
  add column whatsapp_at timestamptz, -- when they agreed to WhatsApp updates; null means no
  add check (email is not null or phone is not null);

drop table login_codes;
-- One row per attempt to prove who you are. The id is a secret known only to the browser or app that asked.
create table auth_challenges (
  id uuid primary key default gen_random_uuid(),
  purpose text not null check (purpose in ('login','confirm','link','passkey_login','passkey_add')),
  identifier text,                       -- email or phone the code went to
  user_id uuid references users,         -- set for everything except signing in
  secret bytea not null,                 -- keyed hash of the code, or the passkey challenge
  attempts int not null default 0,
  used boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index on auth_challenges (identifier, created_at);
create index on auth_challenges (created_at);

create table passkeys (
  id text primary key,
  user_id uuid not null references users,
  public_key bytea not null,
  counter bigint not null,
  transports text[] not null default '{}',
  name text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create index on passkeys (user_id);

alter table sessions add column id uuid not null default gen_random_uuid() unique,
  add column label text not null default 'Unknown device',
  add column created_at timestamptz not null default now(),
  add column seen_at timestamptz not null default now(),
  add column confirmed_at timestamptz not null default 'epoch', -- last time they proved who they are
  add column passkey boolean not null default false;

alter table deliveries add column external_id text;
create index on deliveries (external_id) where external_id is not null;
