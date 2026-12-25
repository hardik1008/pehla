-- Tools for the team's own app.
alter table users add column blocked_at timestamptz, add column block_reason text;
create index on users (phone text_pattern_ops);
create index on users (email text_pattern_ops);
create index on audit_log (created_at desc);
