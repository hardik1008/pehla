# Real money

Startups pay in through Razorpay. Withdrawals go out through RazorpayX to a UPI ID. Without keys both still work by hand from the admin app.

## Get advice first
These aren't settled by code. Ask a payments lawyer and a tax adviser:
- **Holding money.** Shoppers' cashback and startups' funds sit with you for a while. India's prepaid-wallet rules may apply. Cashvapas's design keeps the risk low: shoppers never put money in, can't spend it on Cashvapas, and can only take it out. That is an argument, not an approval.
- **Tax.** Whether tax must be held back on cashback and sharing rewards, and GST on your fees and sponsored places. Cashvapas doesn't deduct any. The monthly files in **Growth** give your accountant the figures.
- **Identity checks.** Whether you must verify people who withdraw above some amount.

## Top-ups
1. Open a [Razorpay](https://razorpay.com) account in the company's name and finish its checks.
2. Put the live key in `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
3. Make a long random secret (`openssl rand -hex 32`) and set it as `RAZORPAY_WEBHOOK_SECRET`.
4. In Razorpay, add a webhook to `https://example.com/api/v1/razorpay/webhook` with that secret and these events: `payment_link.paid`, `refund.processed`, `payment.dispute.lost`.

## Withdrawals
1. Open a RazorpayX current account and keep it funded. It has to cover everything shoppers can withdraw.
2. Add your server's address to its allowed list.
3. Set `RAZORPAYX_ACCOUNT` to the account number.
4. Add a RazorpayX webhook to the same address, with all `payout.` events. If it has a different secret, list both in `RAZORPAY_WEBHOOK_SECRET`, separated by a comma.

Run `./deploy/start.sh`, then try one ₹500 top-up and one ₹100 withdrawal with your own money. Try a refund too.

## What happens by itself
| | |
|---|---|
| Ordinary withdrawal | Sent within about a minute. Safe to retry: Razorpay treats repeats as the same payment |
| ₹5,000 or more in a day, a UPI ID used by two accounts, many returns, many missing-order reports, or sharing with only one or two friends | Waits in **Withdrawals** for a person |
| Bank says no | Money goes back to the wallet, and the person is told |
| No clear answer for 20 hours | Stops and waits for a person, who must look it up at Razorpay first |
| A top-up is refunded or lost in a dispute | Taken back out of the startup's funds |

**Two people for large amounts.** A payment typed in by hand of ₹10,000 or more waits in **To approve** until a second person agrees (`SECOND_PERSON_FROM_PAISE`).

**Money back to a startup.** A founder can ask for unused funds. Online top-ups can come back out after 3 days (`TOPUP_HOLD_DAYS`), and our team sends each one.

**Bank match** compares each day's Razorpay payments and payouts with the books, and lists anything that doesn't agree.

**Pause all** in Withdrawals stops everything at once. Use it first if anything looks wrong.

## Try it without money
```sh
node e2e/fake-razorpay.mjs     # prints settings for the API
node e2e/money.mjs
```
Everything was tested this way and against Razorpay's written documentation, never against Razorpay itself. Do a round with test keys before live ones.
