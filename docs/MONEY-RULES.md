# Money rules

What Cashvapas does with every rupee, in one place. The code is `packages/shared/src/money.ts`, `apps/api/src/rewards.ts` and `apps/api/src/ledger.ts`. If this page and the code disagree, the code is what happens: fix the page or raise it.

## How a sale is split
Amounts are whole paise and rates are hundredths of a percent. There are no decimals anywhere.

| Part | How it is worked out |
|---|---|
| Counted amount | The bill, or the offer's limit per order if that is smaller |
| Cashback, percentage | Counted amount × rate, rounded **down** to a paisa |
| Cashback, fixed | The fixed amount, on bills from the smallest bill up |
| Cashback in points | Rounded down to whole points |
| Friend's share | Counted amount × rate, rounded down |
| Our fee | Counted amount × rate, rounded down |
| What the startup pays | Exactly those three added up. Nothing is lost or made by rounding |

- **Smallest bill.** Below it there is no cashback and no friend's share. Our fee is still charged. *Founder decision, see below.*
- **Chosen items.** An offer on certain items works only where a person checks the bill, because a website tells us a total and nothing else.
- **One offer per order.** Offers never add up. A held drop place replaces the offer's rate.
- **Terms are fixed at the visit.** Each visit keeps the rates, limit, smallest bill and version it was shown. `offer_terms` keeps every version, and its rows can't be changed.

## States of cashback
```mermaid
stateDiagram-v2
  [*] --> OnItsWay: the store or seller confirms the sale
  OnItsWay --> OnItsWay: part refund, worked out again
  OnItsWay --> Ready: return window over, goods handed over, startup can pay
  OnItsWay --> Cancelled: returned
  Ready --> Withdrawn: sent to a UPI ID
  Withdrawn --> Ready: the bank refused it
```
| State | In the database | In the books |
|---|---|---|
| On its way | `pending` | `user_pending` |
| Ready | `confirmed` | `user_available` |
| Cancelled | `reversed` | Back to `brand_funds` |

Cashback stays on its way while the startup's balance is below zero, while it is suspended, or while goods still have to be handed over. Ready cashback doesn't expire.

## Setting money aside
- A startup adds money first. An offer shows only while its budget **and** the startup's funds can pay for an order.
- A confirmed sale moves the whole cost out of the startup's funds at once. That is the reservation.
- A visit doesn't set money aside. Two buyers can both be promised the last of it, and then the startup's balance goes below zero and cashback waits until it pays in. Stall orders and drops have a tighter check.
- The limit per order shrinks as funds run low, so nobody is promised more than is there at that moment.

## Refunds and returns
| What happens | Effect |
|---|---|
| Part refund in the window | The split is worked out again on what was kept. Only the difference moves |
| A refund that takes the order below the smallest bill | Cashback becomes zero |
| Full return in the window | Every part goes back to the startup |
| Return after the window | Refused. Ready cashback isn't taken back |
| A top-up is taken back by the bank | Out of the startup's funds, even below zero |

Every movement has its own reference, so a repeat does nothing. The books must add up to zero after each one.

## Needs the founder's decision
Nothing here was changed on a guess. The first column is what happens today.

| Today | The other choice |
|---|---|
| Our fee is charged on a sale below the smallest bill | No fee when there's no cashback |
| Cashback waits for handover on "money first, goods later" | Count the days from payment |
| Someone who visited before an offer changed gets the old terms | End old visits after some days |
| A visit doesn't reserve the budget | Reserve it for a few minutes |
| Cashback never expires | A limit, which needs legal advice and clear notice |
| One offer per order | Let some offers add up |

## Questions for advisers
These are open. Code can't answer them, and until they are answered **don't take real money**.

| # | Question | Ask |
|---|---|---|
| 1 | Shoppers' cashback and startups' funds sit with us. Is that a prepaid instrument under the RBI's rules? Do the 2026 drafts change it? | Payments lawyer |
| 2 | Does taking top-ups and paying out to others make us a payment aggregator, or can a licensed partner hold the money instead? | Payments lawyer |
| 3 | Whose money is it if a startup or Cashvapas closes? | Payments lawyer |
| 4 | Must tax be held back on cashback, friends' shares or payments to sellers, and from what amount? | Tax adviser |
| 5 | GST on our fee, on paid places and on cashback the startup pays for. Who invoices whom? | Tax adviser |
| 6 | When must we check the identity of someone who withdraws, or of a startup? | Both |
| 7 | What must the startup's agreement say about funding cashback, a negative balance and returns? | Contract lawyer |
| 8 | May cashback terms be changed or ended, and with how much notice? | Consumer lawyer |
