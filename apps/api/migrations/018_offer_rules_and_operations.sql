-- Offer rules, handover, bills, code changes, page states, cases and risk. Only adds: no row is changed or removed.

-- ---------- Offer rules ----------
-- A smallest bill, a fixed reward, and chosen items. Everything defaults to how offers worked before.
alter table offers add column min_order_paise bigint not null default 0 check (min_order_paise >= 0),
  add column flat_paise bigint check (flat_paise > 0),
  add column product_ids uuid[] not null default '{}' check (cardinality(product_ids) <= 60),
  add column version int not null default 1,
  add column starts_at timestamptz, add column status_reason text check (length(status_reason) <= 300);
alter table drops add column status_reason text check (length(status_reason) <= 300);
alter table offers drop constraint offers_status_check, add constraint offers_status_check check (status in ('draft','review','live','paused','rejected','archived')),
  add constraint offers_min_order check (min_order_paise <= order_cap_paise),
  -- A fixed reward also carries a percentage that is never less than it. Every place that sets money aside uses the percentage, so it always sets aside enough.
  add constraint offers_flat_covered check (flat_paise is null or (min_order_paise > 0 and public_bps = member_bps and flat_paise * 10000 <= min_order_paise * public_bps));
-- What an offer promised at each moment. Rows are only ever added.
create table offer_terms (
  offer_id uuid not null references offers, version int not null, terms jsonb not null,
  -- True for offers that existed before versions were kept: these are the terms on that day, not necessarily the first ones.
  backfilled boolean not null default false,
  created_at timestamptz not null default now(), primary key (offer_id, version)
);
create function offer_terms_of(o offers) returns jsonb language sql immutable as $$
  select jsonb_build_object('title', o.title, 'details', o.details, 'coupon', o.coupon, 'publicBps', o.public_bps, 'memberBps', o.member_bps, 'sharerBps', o.sharer_bps, 'platformBps', o.platform_bps,
    'orderCapPaise', o.order_cap_paise, 'minOrderPaise', o.min_order_paise, 'flatPaise', o.flat_paise, 'productIds', to_jsonb(o.product_ids), 'holdDays', o.hold_days, 'startsAt', o.starts_at, 'endsAt', o.ends_at)
$$;
insert into offer_terms (offer_id, version, terms, backfilled) select o.id, 1, offer_terms_of(o), true from offers o;
create trigger offer_terms_append_only before update or delete on offer_terms for each row execute function append_only();
create trigger offer_terms_no_truncate before truncate on offer_terms for each statement execute function append_only();
create function number_offer_terms() returns trigger language plpgsql as $$
begin
  if offer_terms_of(new) is distinct from offer_terms_of(old) then new.version := old.version + 1; else new.version := old.version; end if;
  return new;
end $$;
create function keep_offer_terms() returns trigger language plpgsql as $$
begin
  insert into offer_terms (offer_id, version, terms) values (new.id, new.version, offer_terms_of(new)) on conflict do nothing;
  return null;
end $$;
create trigger offers_number_terms before update of title, details, coupon, public_bps, member_bps, sharer_bps, platform_bps, order_cap_paise, min_order_paise, flat_paise, product_ids, hold_days, starts_at, ends_at on offers for each row execute function number_offer_terms();
create trigger offers_keep_terms after insert or update of title, details, coupon, public_bps, member_bps, sharer_bps, platform_bps, order_cap_paise, min_order_paise, flat_paise, product_ids, hold_days, starts_at, ends_at on offers for each row execute function keep_offer_terms();
-- Copied onto the visit, like the rates. Empty version: a visit from before versions were kept.
alter table clicks add column offer_version int, add column min_order_paise bigint not null default 0, add column flat_paise bigint;

-- ---------- Orders: items, handover, and bills a seller starts ----------
-- A sale a seller starts has no printed code behind it.
alter table orders alter column place_id drop not null;
alter table orders drop constraint orders_handover_check, add constraint orders_handover_check check (handover in ('none','part','done')),
  add column started_by uuid references users,
  -- The seller said they'd hand it over later.
  add column hand_later boolean not null default false;
create table order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders, product_id uuid references products,
  -- Copied, so a later price change never rewrites an old bill.
  name text not null, price_paise bigint not null check (price_paise > 0), qty int not null check (qty between 1 and 99),
  handed int not null default 0, check (handed between 0 and qty)
);
create index on order_items (order_id);
alter table order_events drop constraint order_events_what_check, add constraint order_events_what_check
  check (what in ('placed','paid','cancelled','expired','amount','agreed','confirmed','declined','reported','approved','refused','refunded','returned','started','handed','got'));
-- The seller types it in, the customer says yes on their own phone, and only then is it an order.
create table bills (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands, offer_id uuid not null references offers, made_by uuid not null references users,
  amount_paise bigint not null check (amount_paise > 0), items jsonb not null default '[]',
  -- Only the hash is kept. The secret is in the code on the seller's screen, works once and soon stops.
  token_hash bytea not null unique,
  status text not null default 'open' check (status in ('open','approved','cancelled')),
  order_id uuid unique references orders, expires_at timestamptz not null, created_at timestamptz not null default now(),
  check ((status = 'approved') = (order_id is not null))
);
create index on bills (brand_id, created_at desc);

-- The moves each record may make. The code checks first; this is the last word, whoever asks.
create function order_moves() returns trigger language plpgsql as $$
begin
  if new.status <> old.status and not (old.status || '>' || new.status) = any (array['waiting>accepted','waiting>declined','waiting>cancelled','waiting>expired','expired>accepted','expired>declined','expired>cancelled','declined>accepted']) then
    raise exception 'an order can''t go from % to %', old.status, new.status using errcode = 'check_violation';
  end if;
  if new.handover <> old.handover and not (old.handover || '>' || new.handover) = any (array['none>part','none>done','part>done']) then
    raise exception 'a handover can''t go from % to %', old.handover, new.handover using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger orders_moves before update of status, handover on orders for each row execute function order_moves();
create function reward_moves() returns trigger language plpgsql as $$
begin
  -- Only our team's check can bring a returned order back, and nothing takes back what was released.
  if new.status <> old.status and not ((old.status || '>' || new.status) = any (array['pending>confirmed','pending>reversed']) or (old.status = 'reversed' and new.status = 'pending' and new.checked_at is not null)) then
    raise exception 'a reward can''t go from % to %', old.status, new.status using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger conversions_moves before update of status on conversions for each row execute function reward_moves();

-- ---------- Places, hours, contacts and page states ----------
alter table places add column address text not null default '' check (length(address) <= 200), add column hours jsonb, add column listed boolean not null default false, add column code_at timestamptz not null default now();
-- A printed code that was replaced. It never works again, and says so.
-- codes are only ever retired, never un-retired
create table old_codes (code text primary key, place_id uuid not null references places, retired_by uuid not null references users, retired_at timestamptz not null default now());
create trigger old_codes_append_only before update or delete on old_codes for each row execute function append_only();
create trigger old_codes_no_truncate before truncate on old_codes for each statement execute function append_only();
alter table brands add column sells text[] not null default '{}' check (sells <@ array['online','chat','person']),
  add column phone text check (phone ~ '^\+91[6-9][0-9]{9}$'), add column whatsapp text check (whatsapp ~ '^\+91[6-9][0-9]{9}$'), add column instagram text check (instagram ~ '^[A-Za-z0-9_.]{1,30}$'), add column contact_email text check (length(contact_email) <= 200),
  add column service_area text not null default '' check (length(service_area) <= 120), add column hours jsonb,
  -- "items": customers pick from the list and can't type an amount.
  add column bill_by text not null default 'any' check (bill_by in ('any','items')),
  -- The owner's own switch. Our team's decision is `status`, and shoppers need both.
  add column listing text not null default 'published' check (listing in ('draft','published','archived'));
alter table brands drop constraint brands_status_check, add constraint brands_status_check check (status in ('review','changes','approved','rejected','suspended'));
-- Seven days from Monday, each null (closed) or ["09:00","18:00"]. A closing time before the opening time runs past midnight.
create function open_now(h jsonb, t timestamptz default now()) returns boolean language sql stable as $$
  select h is not null and (
    (h->d->>0 is not null and case when h->d->>1 > h->d->>0 then c >= h->d->>0 and c < h->d->>1 else c >= h->d->>0 end)
    or (h->p->>0 is not null and h->p->>1 <= h->p->>0 and c < h->p->>1))
  from (select extract(isodow from t at time zone 'Asia/Kolkata')::int - 1 d, (extract(isodow from t at time zone 'Asia/Kolkata')::int + 5) % 7 p, to_char(t at time zone 'Asia/Kolkata', 'HH24:MI') c) x
$$;
-- An application someone hasn't sent yet, so they can finish it on another phone.
create table brand_drafts (user_id uuid primary key references users, data jsonb not null, updated_at timestamptz not null default now());

-- ---------- Menus, events and drafts ----------
alter table products drop constraint products_kind_check, add constraint products_kind_check check (kind in ('product','service','event')),
  add column state text not null default 'published' check (state in ('draft','published','archived')), add column section text not null default '' check (length(section) <= 40),
  add column starts_at timestamptz, add column venue text not null default '' check (length(venue) <= 120),
  add constraint products_event check ((kind = 'event') = (starts_at is not null));

-- ---------- Who in a startup changed what ----------
alter table brand_activity add column data jsonb not null default '{}';
alter table brand_activity drop constraint brand_activity_action_check, add constraint brand_activity_action_check check (action in ('sale.added','sale.returned','member.invited','member.joined','member.declined','member.removed','member.left',
  'sale.started','sale.handed','offer.added','offer.changed','offer.live','offer.paused','offer.archived','place.added','place.changed','place.code','page.details','page.contact','page.published','page.hidden','page.archived','page.sent','store.connected','money.takeout','items.changed'));

-- ---------- Cases ----------
alter table tickets drop constraint tickets_topic_check, add constraint tickets_topic_check check (topic in ('order','withdrawal','account','selling','appeal','other')),
  add column owner_id uuid references users, add column outcome text check (outcome in ('answered','fixed','seller_refunded','not_upheld','no_reply','duplicate')), add column resolution text check (length(resolution) <= 500), add column closed_by uuid references users;
-- Notes the team writes to itself. They are never sent to the person.
alter table ticket_messages add column internal boolean not null default false;
alter table missing_orders add column owner_id uuid references users, add column decision_code text check (decision_code in ('payment_seen','seller_agrees','seller_silent','right_amount','no_payment','wrong_seller','returned','duplicate','suspicious'));
create index on audit_log (target, id desc);
create index on audit_log (actor_id, created_at desc);

-- ---------- Patterns a person should look at ----------
-- A flag never punishes anyone by itself. It says what was counted, and someone on the team decides.
create table risk_flags (
  id uuid primary key default gen_random_uuid(), rule text not null,
  user_id uuid references users, brand_id uuid references brands, check ((user_id is null) <> (brand_id is null)),
  detail text not null, level int not null, times int not null default 1,
  status text not null default 'open' check (status in ('open','cleared','acted')), note text check (length(note) <= 300), decided_by uuid references users, decided_at timestamptz,
  first_at timestamptz not null default now(), last_at timestamptz not null default now(),
  unique nulls not distinct (rule, user_id, brand_id), check ((status = 'open') = (decided_by is null))
);
create index on risk_flags (last_at desc) where status = 'open';

-- ---------- Every order, however it was made ----------
-- One row per sale, or per bill that isn't a sale yet. It stores nothing: order, payment, handover and reward are each read from where they are decided.
create view order_book as
  select k.id visit_id, k.brand_id, k.user_id, k.offer_id, k.offer_version, o.id stall_id, v.id sale_id,
    case when o.started_by is not null then 'assisted' when k.in_person then 'stall' when k.code is not null then 'chat' when b.kind = 'partner' then 'store' else 'website' end channel,
    coalesce(k.code, v.external_id) ref, coalesce(v.amount_paise, o.amount_paise) amount_paise, coalesce(v.refunded_paise, 0) refunded_paise,
    case when v.status = 'reversed' then 'returned' when v.id is not null then 'accepted' when o.status = 'waiting' and o.expires_at <= now() then 'expired' else o.status end order_status,
    case when v.status = 'reversed' then 'returned' when v.id is not null then 'received' else o.payment end payment,
    case when v.status = 'reversed' then 'returned' when o.id is not null then o.handover else 'store' end handover,
    coalesce(v.status, 'none') reward_status, coalesce(v.cashback_paise, 0) cashback_paise, v.reward, v.confirm_at, coalesce(v.created_at, o.created_at) at
  from clicks k join brands b on b.id = k.brand_id left join orders o on o.click_id = k.id left join conversions v on v.click_id = k.id
  where not k.is_test and (o.id is not null or v.id is not null);
