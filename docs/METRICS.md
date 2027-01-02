# Where every number comes from

Every figure is counted from the database when the page is opened. None is typed in or estimated, and with no records it is zero or "not enough yet". Days, weeks and months are Indian time.

**An order** is a row in `conversions`. Returned orders (`reversed`) never count. **Sales** are `amount_paise - refunded_paise`, so money given back is taken off. An order waiting at a stall isn't counted until the seller confirms it.

## Founders (`/v1/studio`, only their own startup)
| Number | How |
|---|---|
| Sales today, orders today, sales in 30 days | Orders by the day they were made |
| Visits | `clicks`, without connection tests |
| Visits, orders and sales of an offer | The same, for that offer, all time |
| Funds left | Their `brand_funds` account, which the ledger keeps |
| Customers and what each spent | People with at least one order that wasn't returned |
| Statement | Ledger entries of that month |
| Public numbers page | Only orders whose return window has passed. A repeat buyer bought on two different days |

## The team
| Number | How |
|---|---|
| Sales, our fees, buyers (30 days) | Orders made in the last 30 days: sales, `platform_paise`, different people |
| Released so far | The `platform_revenue` account |
| Came back | People with more than one order ÷ everyone with one, all time |
| Tracked automatically | Orders nobody had to report missing ÷ all orders, 30 days |
| People | Accounts that aren't deleted |
| Patterns waiting | `risk_flags` nobody has decided. A pattern is a count, not a verdict, and each one says what was counted |
| Messages waiting | Open `tickets` |

The **Growth** page is stricter. It also leaves out founders buying from their own startup, so its sales can be lower than the overview's.

| Number | How |
|---|---|
| Buyers who came back | Of people whose first order is over 60 days old, those who ordered again within 60 days |
| Startups that paid again | Startups with two or more paid top-ups ÷ those with one |
| Startups selling | Startups with an order in 30 days |
| Left over | Order fees + sponsored places − payment costs |

## Shoppers
| Number | How |
|---|---|
| Ready to withdraw, on its way | Their ledger accounts |
| Earned so far | Cashback and sharing rewards of confirmed orders. Points aren't money, so they're apart |
| Orders, startups, saved, reviews | Their own rows |
| Your orders | `order_book`: a sale, or a bill that isn't a sale yet. The amount has refunds taken off |
| Sharing: visits, orders, earned | Visits and orders that came through their link |
| Most popular | Each person who visited an offer in 7 days is 1 point and each buyer 20, plus a head start in its first 14 days |

`apps/api/test/environments.test.ts` checks the sales figures against orders it makes by hand, with a part refund and a return.
