-- Roles for the Cashvapas team, and employees for startups. Only adds: nobody's access changes until someone is given a role.
-- Super admins stay in ADMIN_EMAILS, so nobody can make one from inside the app.
alter table users add column staff text check (staff in ('operations','admin'));

-- Someone who sells for a startup they don't own. It starts as an invitation, and counts only once they accept it.
create table brand_members (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references brands,
  email text not null check (email = lower(email)),
  user_id uuid references users,
  invited_by uuid not null references users,
  created_at timestamptz not null default now(),
  joined_at timestamptz,
  unique (brand_id, email),
  check ((user_id is null) = (joined_at is null))
);
-- One startup each, like owners.
create unique index brand_members_person on brand_members (user_id);
create index on brand_members (email) where user_id is null;

-- Who in a startup did what. Rows are only ever added.
create table brand_activity (
  id bigint generated always as identity primary key,
  brand_id uuid not null references brands,
  actor_id uuid not null references users,
  action text not null check (action in ('sale.added','sale.returned','member.invited','member.joined','member.declined','member.removed','member.left')),
  target uuid not null,
  created_at timestamptz not null default now()
);
create index on brand_activity (brand_id, id desc);
create index on brand_activity (target);
create trigger brand_activity_append_only before update or delete on brand_activity for each row execute function append_only();
-- The team's own record gets the same protection.
create trigger audit_log_append_only before update or delete on audit_log for each row execute function append_only();
