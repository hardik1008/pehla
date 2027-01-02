# In-person orders, payment evidence and QR codes

**Status: approved on 2 January 2027, with all seven recommended answers. Built and tested in all three apps and on the phone. Not yet tried at a real stall.** What was added later is under [Added in January 2027](#added-in-january-2027).

## The idea

A startup prints one QR code for its stall. A customer scans it, enters the bill and pays the seller directly, the way they do today. The seller confirms on their own phone, and the cashback appears.

Three rules hold everything else up:

1. **Cashvapas never touches the customer's payment.** It goes straight to the seller, in cash or by UPI.
2. **Only the seller's confirmation, or a decision by our team, creates cashback.** A scan, a typed amount or a payment reference never does.
3. **Order, payment, handover and cashback are four separate facts.** Each has its own status and time.

## One sale, start to finish

Example: a ₹250 bill at a stall giving 10% cashback, with a 2% Cashvapas fee.

| Step | Customer | Seller | Money in our books |
|---|---|---|---|
| 1. Scan | Sees the stall, the offer and the terms | | None |
| 2. Enter ₹250 | Signs in, sees "You get ₹25 once the seller confirms" | The order appears, with a six-letter code | None |
| 3. Pay | Pays the seller directly. May add the UPI reference | Checks their own UPI app or the cash | None |
| 4. Confirm | Sees "₹25 on its way" | Taps **I got ₹250** | ₹30 leaves the startup's funds: ₹25 waiting for the customer, ₹5 waiting for Cashvapas |
| 5. Return window ends | ₹25 is ready to withdraw | | The waiting amounts are released |

At a counter the seller's one tap records three facts: order accepted, payment received, item handed over.

## The four statuses

| Order | Meaning | Who sets it |
|---|---|---|
| Waiting | The customer entered a bill | Customer |
| Accepted | The seller agrees to it | Seller |
| Declined | The seller says it isn't theirs, with a reason | Seller |
| Cancelled | The customer changed their mind before the seller confirmed | Customer |
| Expired | Nobody confirmed it in 2 hours | The system |

| Payment | Meaning | Who sets it |
|---|---|---|
| Not confirmed | Nobody has said anything | |
| Customer says paid | They tapped "I've paid". The reference is optional | Customer |
| Received | The seller has the money | Seller |
| Being checked | The two disagree | Customer, then our team |
| Given back | Some or all was returned | Seller |

| Handover | Meaning | Who sets it |
|---|---|---|
| Not yet | | |
| Handed over | The customer has it | Seller |
| Returned | The customer brought it back | Seller |

| Cashback | Meaning | Who sets it |
|---|---|---|
| None yet | The payment isn't confirmed | |
| On its way, ready, cancelled | The same three states as every order today | The existing ledger |

The screens never show "paid" when only the customer has said so. They show "You said you paid. Waiting for the seller."

## When money moves

Every movement uses functions that exist and are tested today. No new kind of account is needed.

| Event | Function | Effect |
|---|---|---|
| Seller confirms the payment | `recordOrder` | Startup funds to waiting cashback and waiting fee |
| Part of the money is given back | `refundOrder` | Cashback is worked out again on what was kept |
| Everything is returned | `reverseOrder` | The whole cost goes back to the startup |
| The return window ends | `confirmDue` | Waiting becomes ready |
| Our team corrects an amount | `correctOrder` | Only the difference moves |

- **Terms are fixed when the order is made.** A later change to the offer doesn't affect it.
- **Repeats are harmless.** Two taps, or two employees confirming together, record one sale.
- **A seller low on funds** works as today: the order counts, the cashback waits, and the offer hides until they top up.
- **After the window closes** a return can't take cashback back. That is also today's rule.

## When something goes wrong

| What happens | Result |
|---|---|
| The seller sees a different amount | They enter theirs. The order stays Waiting until the customer agrees, and nothing counts before that |
| The seller declines, but the customer paid | The customer can ask our team to check |
| The seller doesn't answer, and the customer paid | After 10 minutes the customer can report it. The seller has 72 hours, then our team decides (decision 1) |
| The customer entered a bill and left | It expires. Nothing was recorded |
| The seller confirms by mistake | They mark it returned, and the cost goes back |
| The seller wrongly marks a return | The customer disputes it, as they can today |
| The seller's phone is offline | The order waits in their list. They can confirm it for 7 days, even after it shows as Expired |
| The customer's phone is offline | No order can be made, so there is no cashback. The page can't be opened either, so nothing was promised |

## Payment evidence

**Collected:** whether the payment was cash or UPI, and an optional UPI reference number.

**Not collected:** screenshots, bank details or the customer's UPI ID. A screenshot is easy to fake and often shows private bank details.

- The seller and our team see the reference. It helps them look the payment up; it isn't proof.
- One reference can't be used for two orders at the same startup.
- It is removed when the customer deletes their account.

## QR codes

- The code opens `<shop address>/at/<place code>`. A phone's camera is enough; no app is needed.
- It holds no amount, offer or secret, so a photo of it is worth nothing. Each place code is random and permanent.
- A startup can have several places, such as "Main gate" and "Hostel 4". It can rename or switch off each one.
- A printed code always shows today's offer, so changing the offer doesn't mean reprinting.
- If the startup is hidden, paused or out of funds, the page says so before the customer pays. It never promises cashback that isn't available.
- **Print nothing until the final web address is set up.** A printed code can't be changed.

## Preventing abuse

| Risk | Protection |
|---|---|
| Someone scans from home and claims an order | Nothing counts until the seller confirms |
| An employee confirms their own purchase | Refused, as today |
| Owners and employees buying from themselves | No cashback, as today |
| A seller and a friend invent sales | The seller pays the cashback and the fee from funds they already added, so they lose money. Unusual withdrawals are already held for a person |
| A top-up is later reversed by the bank | The startup goes below zero and its waiting cashback stays locked, as today. A return window of at least one day gives this time to show (decision 3) |
| Somebody floods a stall with orders | One waiting order per customer at each startup, and a limit per person |
| One purchase earns twice, by QR code and by typed code | The seller is warned about a similar sale to the same customer that day |

## What changes in each app

| App | Change |
|---|---|
| Customer | The scan page, the bill and waiting screens, and an order page showing the four statuses |
| Business, owner | Waiting orders at the top of Orders, a **QR codes** screen with a printable code for each place, partial returns |
| Business, employee | The same waiting orders. They can confirm, decline and mark returns |
| Admin | A timeline of who did what on each disputed order |

The six-letter code and **New sale** keep working exactly as they do now.

## Technical design

One new migration, which only adds:

| Table | Holds |
|---|---|
| `places` | Startup, name, random code, on or off |
| `orders` | Startup, place, customer, visit, amount, the order, payment and handover statuses, payment method and reference, the seller's amount if it differs, and expiry |
| `order_events` | Who changed what and when. Rows can't be edited or deleted |

Cashback, returns and checks are not copied into `orders`. They are always read from `conversions` and `missing_orders`, so they can't disagree. The link to a sale is the visit.

The rules are in `place-orders.ts`, the addresses in `routes/place-orders.ts` and the tests in `orders.test.ts`. Points the code respects:

- **Visits.** Each order creates one row in `clicks`, which fixes the terms and the customer. One visit can have one QR order.
- **Order number.** The six-letter code is the order number, so a QR order and a report about it can't both pay.
- **New source, `place`.** Today's protections for hand-typed sales check for the source `manual`. They must cover `place` too, including the rule that a much smaller amount can't quietly settle a customer's report.
- **Two existing background jobs.** One looks at unanswered reports after 72 hours and sends them to our team. At first only QR orders went there and other reports were approved by themselves. Since January 2027 a person decides all of them. The other asks people a day later whether they ordered with their code, and must skip QR orders.
- **Startups with a website.** Hand-typed sales are refused for them today. QR orders need their own route, and must not mark a broken website connection as healthy.
- **Lock order.** The `orders` row is locked after the visit and the missing order, and before `recordOrder` takes its own locks.
- **Return window.** `recordOrder` needs to accept a minimum window for this source.
- **Access.** Confirming uses `mySales`. Places use `myBrand`. Every change writes to `order_events`.
- **Waiting screens** ask for news every few seconds, like drop counters do.

## Left out of the first version

| Left out | Why |
|---|---|
| Paying through Cashvapas | It would mean holding customers' money, which needs legal advice first |
| Delivery | No addresses are kept, and nobody tracks a parcel. Collecting later is built |
| Drop prices by QR code | Drops hold a place for a limited time. The page tells anyone holding one to use the code they already have |

## Added in January 2027

| Added | How it works |
|---|---|
| Items on a bill | The customer or seller picks from the startup's list. Prices come from our records, never from the phone |
| Seller shows a code | The seller types the sale in and shows a code. The customer scans it and says yes on their own phone. The seller then confirms the money, like any other order |
| Money first, goods later | The seller can hand over later, or some of it at a time. Cashback waits until all of it is handed over. The customer can say "I have it" if the seller forgets |
| Replacing a printed code | The old one stops at once, says so, and can never come back |
| Opening hours and address | Shown for each place the owner chooses to list |

### How each fact moves

```mermaid
stateDiagram-v2
  state "Order" as O {
    [*] --> Waiting
    Waiting --> Accepted: seller has the money
    Waiting --> Declined: seller, with a reason
    Waiting --> Cancelled: customer
    Waiting --> Expired: 2 hours
    Expired --> Accepted: seller, within 7 days
    Expired --> Declined: seller
    Expired --> Cancelled: customer
    Declined --> Accepted: our team decides for the customer, or the seller agrees after all
  }
```
```mermaid
stateDiagram-v2
  state "Payment" as P {
    [*] --> NotConfirmed
    NotConfirmed --> CustomerSaysPaid: changes nothing in the books
    NotConfirmed --> Received: seller confirms
    CustomerSaysPaid --> Received: seller confirms
  }
```
```mermaid
stateDiagram-v2
  state "Handover" as H {
    [*] --> NotYet
    NotYet --> Part: some items
    NotYet --> Done: all, or the customer says so
    Part --> Done
  }
```
A seller's bill goes from open to approved, dropped or run out (15 minutes), and never back. The database refuses any other move, whoever asks.

### The domain in one picture
```mermaid
erDiagram
  STARTUP ||--o{ PLACE : "sells at"
  STARTUP ||--o{ OFFER : "has"
  OFFER ||--|{ OFFER_TERMS : "every version"
  OFFER ||--o{ VISIT : "fixes terms and customer"
  VISIT ||--o| ORDER : "stall bill"
  ORDER ||--o{ ORDER_ITEM : "lists"
  ORDER ||--|{ ORDER_EVENT : "who did what"
  VISIT ||--o| SALE : "the reward record"
  SALE ||--|{ JOURNAL : "moves money"
```
`order_book` is a view over these. It shows every kind of order in one list and stores nothing itself.

### Addresses
| Address | Who | Does |
|---|---|---|
| `GET /v1/at/:code` | Anyone | What a printed code opens |
| `POST /v1/at/:code/orders` | Signed in | Makes an order |
| `GET /v1/bills/:token`, `POST /v1/bills/:token/approve` | Anyone to look, signed in to approve | A seller's code |
| `GET /v1/my-orders` | Signed in | Every kind of order |
| `GET /v1/place-orders/:id` and its steps | The customer | Paid, cancel, agree, I have it |
| `/v1/studio/place-orders`, `/v1/studio/bills` | Owner and employees | Confirm, decline, hand over, return, start a bill |
| `/v1/studio/places`, `/v1/studio/places/:id/code` | Owner | Places and replacing a code |

### Doing it twice, and things failing
| Step | What makes a repeat safe |
|---|---|
| Making an order | A key from the phone. The same key gives the same order |
| Approving a seller's code | It works once, for one person. They get the same order if they tap again |
| Confirming | The order is locked. The sale's number is the visit's code, which can be used once |
| Handing over | The phone sends how many they have so far, not how many to add |
| Returning | A key for each tap, and the books refuse the same reference twice |

If the connection drops, nothing counts until the server has answered, and trying again is safe. If the server stops in the middle, the whole step is undone. The screen then asks the server what is true. It never guesses.

## Keeping codes safe

There are two kinds of code, and they are safe for different reasons.

| | Printed code | Seller's code on a screen |
|---|---|---|
| Opens | `/at/<place>` | `/bill/<secret>` |
| Lasts | Until replaced | 15 minutes, one use |
| If someone photographs it | They see a public page. Nothing is earned until the seller has the money | Someone else could approve it first. The seller sees that it was taken and makes a new one, and still has to confirm the money |
| If someone sticks another code over it | The page shows the startup's name and place, so the customer can see it's the wrong one. The seller sees no order | Not possible |
| Kept as | The code itself. It's public | A fingerprint only. The secret can't be read from the database or the request log |
| Guessing | Random, and no use to anyone who finds one | 32 random characters that last 15 minutes, and a limit on tries |

Neither holds a price, a rate or anything about a person. The server works all of those out.

## Using it at a stall

**Before opening**
1. In Cashvapas Business, open **QR codes** and add the stall. Set its hours.
2. Check that the offer says it is live and that funds cover the day.
3. Print the code from the final web address, and scan it once with a phone that isn't yours.

**For each sale**
1. The customer scans and enters the bill, or you type it in and show them a code.
2. Take the money the way you always do.
3. **Look at your own UPI app or the cash in your hand.** The customer's screen isn't proof, even if it says they paid.
4. Tap **I got** with the amount. If it's different, type what you got and the customer agrees on their phone.
5. If they collect later, choose to hand over later.

**If something is wrong**
| Problem | Do this |
|---|---|
| It isn't your customer, or no money came | Decline, with a reason |
| You confirmed by mistake | Mark it returned |
| Your phone had no signal | Confirm later, within 7 days |
| A code is damaged, lost or covered | **Replace code**, then print the new one |
| The customer says you didn't answer | It goes to our team after 72 hours. You can still answer before that |

## Order of building

1. **Server:** tables, order rules, and tests for repeats, two people at once, returns, disputes, each role, and a sound ledger. *Done.*
2. **Business app:** waiting orders, places and printable codes. *Done.*
3. **Customer app:** scan, bill, waiting and order pages. *Done.*
4. **Admin:** order search and the order timeline. *Done.*
5. **A trial** with one or two stalls and small amounts, before printing for more.

Each step is tested and shown before the next one starts.

## Decisions, all approved as recommended

| # | Question | Approved | Not chosen |
|---|---|---|---|
| 1 | A customer says they paid, and the seller never answers. Who wins? | Our team decides after 72 hours | The customer wins automatically. Faster, but false claims get easier. Every other missing order now follows the same rule |
| 2 | How long does an unconfirmed order wait? | 2 hours, and the seller can still confirm for 7 days | End of the day |
| 3 | What is the shortest return window for in-person sales? | 1 day, even for food | The offer's own setting, which can be 0 |
| 4 | Can employees confirm that money was received? | Yes. The owner sees who did | Owner only. Safer, but the owner must be at the stall |
| 5 | What payment evidence do we ask for? | An optional UPI reference, no screenshots | Make the reference compulsory for UPI |
| 6 | Who can use a QR code during the pilot? | Anyone signed in, at the public rate. Members get the member rate | Members only |
| 7 | What may a startup do with places? | Up to 10, without our approval | We approve each place |

Decisions 1 and 3 affect money directly. Changing any of them later doesn't touch past orders.
