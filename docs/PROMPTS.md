# Prompt pack

Give these to Claude Code one at a time, in order. Commit after each. `CLAUDE.md` holds the standing rules, so the prompts don't repeat them.

**Prompts marked "built" are already in this repository.** Keep them to rebuild from scratch or to explain the product. **Start from prompt 8.**

Add this to the end of any prompt:

> Read CLAUDE.md and the code this touches first. If a product decision is missing, ask me before coding. Finish the feature completely, test it, run it, and tell me plainly what you could not verify.

## Built

### 1. Product and architecture (built)
> Design a cashback marketplace where startups from our campus sell to students and the public. Three audiences: shoppers who want money back, founders who want customers, and admins who approve and pay. Shoppers click through to the startup's own store, the store's server reports the order, and cashback unlocks after the return window. Verified campus emails get a higher rate. Anyone can share a link and earn when a friend buys. Startups prepay, so we never owe money we haven't received. Choose the simplest architecture that is correct with money and can grow. Write down the decisions, the money flows and what you are leaving out.

### 2. Ledger and schema (built)
> Build the PostgreSQL schema and a double-entry ledger in integer paise. The database must reject unbalanced journals, edits to entries, and negative user balances. Copy offer terms onto each click. Prove with tests that twenty parallel copies of one order pay once, parallel withdrawals can't overspend, returns undo exactly, and concurrent releases don't deadlock.

### 3. API (built)
> Build the Fastify API: email code login, public offer feed with search and cursor paging, clicks, wallet, withdrawals with idempotency keys, founder studio, admin queue, and an HMAC-signed order API for stores. Add rate limits, origin checks, revocable sessions, health checks and clean shutdown. Test that people can only reach what is theirs.

### 4. Visual identity (built)
> Make it look like a shop investors would trust: white pages, near-black text, one red, large product photos and one strong typeface. Keep one thing nobody else has: a numbered matchbox label that each buyer collects. Generate its artwork from the startup's category and colour, and use it where a photo is missing. Use the same look on web and mobile.

### 5. Web app (built)
> Build the Next.js web app: discover, startup page with a live "spend this, get this back" calculator, login, wallet and withdrawals, and a founder studio with charts and a cost preview. Public pages render on the server. Cover loading, empty, error, dark mode, keyboard use and 390px phones.

### 6. Mobile app (built)
> Build the Expo app for iOS and Android with discover, startup, login, wallet and profile. Reuse the shared client, money maths and artwork. Store the session in the Keychain or Keystore. Add haptics, pull to refresh, native sharing and safe retries.

### 7. Delivery basics (built)
> Add Dockerfiles, CI, sample data, a browser test of the full journey, a store integration guide and a README that gets a new developer running in five minutes.

## Next: needed before real money

### 8. Hosting
> Deploy a staging and a production copy to [your host]. Use managed PostgreSQL with point-in-time recovery, and practise one restore. Run migrations before each release. Set `TRUST_PROXY_HOPS` to match the real proxy chain and verify it can't be spoofed. Configure [email provider] and test that login codes reach Gmail and our campus inbox.

### 9. Startup top-ups
> Let founders add funds through [Razorpay or Cashfree] in the studio. Credit the ledger only from a verified webhook, once per payment id, and handle late, repeated and out-of-order webhooks. Support refunds of unused funds. Add a daily job that compares gateway settlements with the ledger and alerts on any difference.

### 10. Automatic UPI payouts
> Send withdrawals through [payout provider]. Verify the UPI ID before the first payout. Keep the statuses requested, processing, paid and failed. A timeout means "unknown", never "failed", so check with the provider before retrying. Hold unusual withdrawals for admin review.

### 11. Compliance
> Our lawyer and accountant have confirmed these rules: [paste them]. Implement identity checks at the required thresholds, tax records and statements for sharers and startups, GST invoices for our fee, terms and privacy pages, data export, and account deletion that keeps the financial records we must retain.

### 12. Fraud controls
> Add fraud checks for self-buying rings, fake orders between friends, many accounts on one device or UPI ID, and click flooding. Score each order, hold risky ones for review with the reasons shown, and never tell the shopper more than "we're checking this order". Measure false positives on our real order history.

### 13. Observability and security
> Add error tracking, structured metrics and alerts for failed payouts, a stuck worker, any ledger mismatch and a drop in reported orders. Require two-step login for admins and a second admin's approval for payouts over [amount]. Then review the whole codebase as an attacker and fix what you find.

## Next: growth

### 14. One-click store connections (partly built)
> Build a Shopify app and a WooCommerce plugin that save the click id, report paid orders and report refunds automatically. Add a test mode in the studio that shows founders each step passing or failing.

### 15. Partial returns (built)
> Support partial refunds. Keep order revisions, reduce cashback in proportion, and handle refunds that arrive after release. Extend the ledger tests to cover every order of events.

### 16. Photos and founder pages (partly built)
> Let founders upload product photos and a short founder video through signed uploads. Resize, strip metadata, check content, and serve from a CDN. Keep the matchbox label as the fallback and the frame.

### 17. Notifications (built)
> Notify people when cashback is tracked, unlocked and paid, and notify founders on their first order and when funds run low. Use an outbox so nothing is lost. Add in-app, email, browser push and app push, with per-topic switches, quiet hours at night, one delivery per device, and clean-up of old devices. A shared phone must never show the previous person's updates.

### 18. Reach beyond campus
> Build a creator programme: creator pages, link performance, shareable story images made from the label art, and campus-versus-campus leaderboards. Add Google and Instagram-ready link previews. Reward confirmed orders, never clicks.

### 19. Launch days (built)
> Add launch events: a scheduled drop, a countdown, limited higher cashback for the first [N] buyers, and a live count of real orders. The limit must hold exactly when thousands click at once.

### 20. App store release
> Prepare both store releases: final name and bundle ids, universal links so shared links open the app, push credentials (docs/PUSH.md), screenshots, privacy labels, account deletion inside the app, and a demo account for reviewers. Test on one older Android phone and one iPhone, and list anything likely to be rejected.

### 21. Scale test
> Load-test staging with a realistic mix: [N] shoppers browsing, 5% clicking, bursts of orders for one popular startup. Find the first bottleneck with measurements, fix only that, and repeat until we hold [target] at p95 under 300 ms.

### 22. Store connection engine (built)
> Build one onboarding engine for every kind of store: Shopify, WooCommerce, own website, Instagram or WhatsApp, and affiliate networks. Detect which one a founder uses, walk them through it, and prove it with test orders before any shopper is sent there. Log every message with what we did about it. Keep checking after launch, hide stores that stop reporting, and bring them back when they recover. Test it strictly: forged messages, repeats, returns in any order, dead pages and silence.

### 23. Admin app (built)
> Build the team's side as its own app on its own address, usable on a phone. Include a business overview, one review queue, stores with their connection health, withdrawals, people with block and unblock, product reviews, and a log of every action. The shop must not contain or forward any of it. Ask for proof of identity before money moves.

### 24. Trust features (built)
> Fix what people dislike most about cashback apps. Show each order's progress step by step. Let shoppers report a missing order and approve it if the startup doesn't answer in 72 hours. Let only real buyers write reviews. Give every buyer a permanent customer number. Give founders a page of verified numbers to show investors.

### 25. Connect the first real stores
> We have a real [Shopify / WooCommerce / network] store ready: [details]. Connect it on staging, compare every field in its real messages with what `adapters.ts` reads, fix any difference, and add those messages (with personal details removed) as test cases.

### 26. Passkeys in the mobile app
> Add passkey sign-in and confirmation to the Expo app for iOS and Android, using the same server endpoints. Set up the domain association files. Test on real phones.

### 27. Browser extension
> Build a small extension that tells a shopper when the shop they are on gives cashback on Cashvapas, and activates it in one click. Read only the shop's address, and only for shops on our list. Never replace another site's referral.
