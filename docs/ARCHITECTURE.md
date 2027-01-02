# Architecture

One API process, one PostgreSQL database, and four clients (shop, business, admin and mobile) that share types and money maths. Who each app is for and what each role may do is in [three apps, one system](THREE-APPS.md). It is a modular monolith on purpose: order, budget and wallet changes must succeed or fail together, and one database transaction does that better than several services.

## How money moves
Amounts are integer paise and rates are integer basis points. Every movement is a double-entry journal that sums to zero, which the database itself enforces. Entries can't be edited or deleted.

| Event | From | To |
|---|---|---|
| Startup tops up | external | brand funds |
| Order reported | brand funds | buyer pending, sharer pending, platform pending |
| Return window closes | pending | available, platform revenue |
| Order returned in time | pending | brand funds |
| Withdrawal requested | available | payout clearing |
| Withdrawal paid / failed | payout clearing | external / available |
| Sponsored place bought | brand funds | platform revenue |
| Top-up refunded or disputed | brand funds | external |

## Decisions
- **Exactly once.** Orders are unique per brand and order id, journals per reference, withdrawals per idempotency key. Retries and parallel copies change nothing.
- **Promises are kept.** Offer terms are copied onto the click, so later edits don't affect it.
- **We never pay out money we haven't received.** Orders from earlier clicks can push a startup slightly past its budget or funds. Its offers then hide, and its cashback stays pending until it tops up.
- **No hot rows for shared accounts.** Platform totals are summed from entries. Only user and brand balances are cached. A very busy brand still serialises on its own balance row.
- **Sessions** are random tokens stored hashed, so they can be revoked. The web uses an HttpOnly cookie and mobile uses the Keychain or Keystore.
- **Launch drops** promise a higher rate to the first N buyers. "Claim" holds a place for 30 minutes, plus 15 minutes for the store to report the order, and unused places reopen. The database refuses to go past N. A later order gets the drop rate only if a place is free, otherwise the normal rate. Lock order is always claim, then drop, then accounts.
- **Events use a transactional outbox.** An event is saved in the same transaction as the change it describes, so neither can exist without the other. Each consumer (in-app, email) has its own delivery, retries and backoff. In-app is exactly once. Email is at least once, so a crash can repeat a message but never lose it. After eight failures a delivery is marked dead and shown in admin. Push uses the same events with one delivery per device ([setup](PUSH.md)). To add analytics, add a consumer in `events.ts`.
- **Live counters poll** every 3 to 4 seconds from a one-second cache, so viewers don't add database load. That is simpler than sockets and works behind any CDN.
- **Limits follow people.** A campus can share one internet address, so fair-use limits are per session, with a high per-address ceiling for floods.
- **One engine for every store.** Shopify, WooCommerce, own websites, chat sellers and affiliate networks are small adapters that turn messages into order, refund, cancel or ignore. The engine does the rest once: proof before going live, a log of every message, health checks and hiding ([details](INTEGRATION.md)).
- **Missing orders have a deadline.** A shopper reports one, the startup has 72 hours, then our team decides. Silence is never a yes. Declined reports can go to our team.
- **Partner stores run on credit.** Networks pay weeks later, so a partner may go below zero up to a limit. Its cashback unlocks only once its balance is back above zero.
- **Admin is a separate app** on its own address. The API accepts browser changes to admin routes only from there, the shop doesn't forward them, and in production an admin needs a passkey.
- **Deleting an account** removes who the person is and keeps the money records the law requires.
- **Real payments** ([setup](PAYMENTS.md)). A withdrawal is counted as tried before it is sent, and repeats carry the same key, so a crash can't pay twice. Razorpay's messages may repeat or arrive out of order, so each one is judged against our own record. If one never comes, we ask.
- **Problems reach a person.** Failed jobs, late money and wrong books become alerts, one per problem, emailed once a day until solved.
- **Worker** runs inside each API process. `for update skip locked` lets several run at once.
- **Feed** is identical for everyone, cached for 15 seconds, and paged by cursor.

## When it grows
Do these when measurements call for it, in this order: set `REDIS_URL` once there are several API instances; put a CDN in front of the feed; add a read replica for studio analytics; partition `clicks` by month; roll up daily stats; move the worker to its own process.

## Not built yet
Tax deduction, identity checks and passkeys in the mobile app. The first two depend on [advice](PAYMENTS.md).
