-- Shops that sell in chats have no order numbers, so the shopper can say how they paid instead.
alter table missing_orders add column payment_ref text check (length(payment_ref) <= 40);
-- For asking shoppers the next day whether they bought.
create index on clicks (created_at) where code is not null;
