-- A shopper can say a chat seller got their order wrong: marked as returned when it wasn't, or too low an amount.
-- It is a missing-order report about an order we already have, and always goes to our team.
alter table missing_orders add column conversion_id uuid references conversions, add column note text check (length(note) <= 300);
-- One look per order. Our team's answer is final.
create unique index on missing_orders (conversion_id) where conversion_id is not null;
-- After our team has corrected an order, the seller can't undo it.
alter table conversions add column checked_at timestamptz;
