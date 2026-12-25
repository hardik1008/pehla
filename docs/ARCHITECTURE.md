# Architecture

One API process, one PostgreSQL database, and two clients that share types and money maths. It is a modular monolith on purpose: order, budget and wallet changes must succeed or fail together, and one database transaction does that better than several services.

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

## Decisions
- **Exactly once.** Orders are unique per brand and order id, journals per reference, withdrawals per idempotency key. Retries and parallel copies change nothing.
- **Promises are kept.** Offer terms are copied onto the click, so later edits don't affect it.
- **We never pay out money we haven't received.** Orders from earlier clicks can push a startup slightly past its budget or funds. Its offers then hide, and its cashback stays pending until it tops up.
- **No hot rows for shared accounts.** Platform totals are summed from entries. Only user and brand balances are cached. A very busy brand still serialises on its own balance row.
- **Sessions** are random tokens stored hashed, so they can be revoked. The web uses an HttpOnly cookie and mobile uses the Keychain or Keystore.
- **Worker** runs inside each API process. `for update skip locked` lets several run at once.
- **Feed** is identical for everyone, cached for 15 seconds, and paged by cursor.

## When it grows
Do these when measurements call for it, in this order: set `REDIS_URL` once there are several API instances; put a CDN in front of the feed; add a read replica for studio analytics; partition `clicks` by month; roll up daily stats; move the worker to its own process.

## Not built yet
Payment gateway top-ups, automatic UPI payouts, KYC and tax handling, image uploads, notifications, partial refunds, and fraud scoring. The prompt pack covers each one. Holding and paying out user money in India carries legal duties, so get advice before real money flows.
