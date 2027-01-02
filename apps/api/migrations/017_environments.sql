-- Which environment this database belongs to. Written once, by the first update that finds it empty, and never changed.
-- The server refuses to start against another environment's database, so one wrong setting can't mix pretend and real money.
create table environment (
  one boolean primary key default true check (one),
  name text not null check (name in ('development','testing','staging','production')),
  set_at timestamptz not null default now()
);
create trigger environment_append_only before update or delete on environment for each row execute function append_only();
create trigger environment_no_truncate before truncate on environment for each statement execute function append_only();

-- Made up for trying things out. Everything else a sample person or startup has hangs off these three.
alter table users add column sample boolean not null default false;
alter table brands add column sample boolean not null default false;
alter table campuses add column sample boolean not null default false;
-- Names ending in .example are reserved and can never belong to a real person.
update users set sample = true where email like '%.example';
update brands b set sample = true from users u where u.id = b.owner_id and u.sample and b.website_url like '%/demo-store?shop=%';
update campuses c set sample = true where slug like 'sample-%' and exists (select 1 from campus_domains d where d.campus_id = c.id and d.domain like '%.example');

create function no_samples_when_live() returns trigger language plpgsql as $$
begin
  if exists (select 1 from environment where name = 'production') then
    raise exception 'sample data is not allowed in the production database' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger users_no_samples before insert or update of sample on users for each row when (new.sample) execute function no_samples_when_live();
create trigger brands_no_samples before insert or update of sample on brands for each row when (new.sample) execute function no_samples_when_live();
create trigger campuses_no_samples before insert or update of sample on campuses for each row when (new.sample) execute function no_samples_when_live();

-- What a cleanup hid, and how each row was before, so it can be put back exactly.
create table sample_batches (
  id bigint generated always as identity primary key,
  reason text not null check (length(reason) between 5 and 300),
  backup text not null,
  before jsonb not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
