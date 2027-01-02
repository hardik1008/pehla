# Cashvapas: complete project brief

Written on 2 January 2027, from the code and documents in the project.

## How to use this brief (for ChatGPT)
You are my planning partner. I'm the founder. Another AI, Claude Code, has the code on my computer and does the building. Your job is to help me decide **what** to build and why, then write clear prompts that I paste into Claude Code.

- Treat this brief as the truth about what exists. If something isn't here, ask me. Don't assume it exists.
- Push back. If an idea doesn't help us get or keep real customers, say so.
- Don't suggest rebuilding, or changing the technology, without a strong reason.
- Section 12 explains how to write a prompt for Claude Code.

---

## 1. The short version
**Cashvapas** (earlier name: Pehla) is a cashback marketplace for India. Shoppers buy from startups built on college campuses and get real money back to their UPI. Startups pay only when an order comes in. Anyone can share a link and earn when a friend buys. Big stores such as Ajio, Myntra, Flipkart and Amazon can be added through affiliate programmes, the way CashKaro earns.

**Where it stands:** the product is built and tested on a computer. It is **not online**, has **no real customers, startups or revenue**, and has **never handled real money**. Every startup in it today is made-up sample data.

**The biggest need is proof from real customers, not more features.**

## 2. The problem
| Who | Their problem |
|---|---|
| Campus startups | Getting the first customers is hard. Ads cost money before any sale. Many sell only on Instagram or WhatsApp, have no website, and can't prove their sales to an investor |
| Shoppers | Cashback apps cover big brands, often take months to confirm, and leave people chasing orders that never show up |
| People who share good finds | They send friends to small brands and earn nothing for it |

## 3. The solution
1. A startup lists itself (or our team adds it), sets a cashback offer and adds money in advance.
2. A shopper opens the startup's page on Cashvapas and goes to the startup's own store with a tracking code.
3. The store tells us about the order. Shopify, WooCommerce and own websites do it automatically. Chat sellers use a six-letter code.
4. Cashback shows as waiting, then unlocks when the return window closes.
5. The shopper withdraws to UPI, from ₹100.

**Example.** A ₹1,000 order with 10% cashback, a 5% sharing reward and our 2% fee costs the startup ₹170: ₹100 to the buyer, ₹50 to the person who shared, ₹20 to us.

### What makes it different
- **Works without a website.** Instagram and WhatsApp sellers can join. Buyer and seller each confirm the order, so a startup with no website can still prove its sales.
- **Customer numbers.** Your first order makes you customer 7, or 70, of that startup, for good. You collect a numbered matchbox label for it.
- **Launch drops.** Much higher cashback for the first buyers, with a live count that can't be oversold.
- **Missing orders have a deadline.** The startup gets 72 hours to answer, then our team decides.
- **Verified numbers page.** Founders can show investors real orders and repeat buyers that they can't edit.
- **Stores must prove themselves.** No shopper is sent to a store until a test order has worked. Stores that stop reporting are hidden.

## 4. Who uses it
| Person | What they do |
|---|---|
| Shopper | Finds startups, buys, tracks cashback, withdraws, reviews |
| Campus shopper | Same, with a higher rate for a verified campus email |
| Sharer | Shares links and earns when a friend buys |
| Founder | Runs their startup in Cashvapas Business |
| Our team | Approves, pays, helps and watches for problems in a separate admin app |

## 5. How we make money
| Source | How it works | Today |
|---|---|---|
| Fee on startup orders | A share of each order | 2%. The plan is 5% later, and the pilot should test 8% |
| Sponsored places | A startup pays to appear at the top | ₹300 a day, 2 places |
| Big-store commission | The store pays us; we keep the part we don't give shoppers | Built, not earning. No account approved yet |

### The numbers
From our financial model's Base version. **Every input is an assumption**, not a result.

| One ₹600 order | At 2% | At 5% |
|---|---|---|
| Our fee | ₹12 | ₹30 |
| Left after payment, withdrawal and message costs | ₹6.42 | ₹23.99 |

| Our fee | Kept per mature campus a month | Campuses needed to cover the year-3 team |
|---|---|---|
| 2% | ₹1,006 | 1,421 |
| 5% | ₹15,812 | 90 |
| 8% | ₹30,617 | 47 |
| 10% | ₹40,487 | 35 |

| Base plan | Year 1 | Year 2 | Year 3 |
|---|---|---|---|
| Sales through Cashvapas | ₹80 lakh | ₹9.27 crore | ₹23.65 crore |
| Our income | ₹3.75 lakh | ₹51.97 lakh | ₹1.25 crore |
| Loss | ₹71 lakh | ₹1.04 crore | ₹1.28 crore |

- The Base plan reaches 61 campuses and **never has a month without a loss in three years**. The low fee is the main reason.
- It needs about ₹1.28 crore for the first 18 months.
- Main Base assumptions: 6,000 students on a campus, 6% of them buying each month once it's mature, 1.3 orders each, one outside buyer for every campus buyer, 12 startups on a campus.
- The model doesn't include big-store commission.

## 6. Competition
**CashKaro** is the main comparison. It reported about ₹600 crore revenue in FY26, over 1,500 brands and about 25 million users (its own figures, as reported by Inc42). Its sharing app is EarnKaro.

- **They're better at:** reach, number of brands, trust, price comparison, coupons, instant gift cards, bank deals.
- **We're different in:** startups and sellers without websites, faster confirmation (usually 7 to 14 days), missing-order deadlines, sharing built in, customer numbers, launch drops.

**Open question:** big stores make us look more like CashKaro, where we're weakest. Should they be a way to bring in shoppers, a real income source, or wait until the startup side is proven?

## 7. What's built

### Shop website
- Browse, search, and filter by category and campus; big stores page; deals page
- Startup pages with a "spend this, get this back" calculator, reviews and sharing
- Wallet: waiting and ready money, step-by-step order progress, UPI withdrawals, points, gift cards, missing-order reports, disputes
- Products with prices and availability, and what our team checked about each startup
- Buying at a stall: scan a code, enter the bill, pay the seller, track the order
- Messages to our team, beside an order or from Help, and a page of sharing rewards
- Startups you've backed, updates, notification choices, account security, data download, account deletion
- Sign-in by email code, WhatsApp code or passkey

### Cashvapas Business (its own app)
- Sign up, photos, story, offers, launch drops, sponsored places
- Store connection for Shopify, WooCommerce, own website, and Instagram or WhatsApp, each with a test
- Orders, typing in chat orders, answering missing orders, replying to reviews
- Products, printable QR codes, and customers waiting at the stall
- Customers by number, monthly statements, taking unused funds back out, and help from our team
- Employees who can only record sales
- Top-ups, sales charts, and a public page of verified numbers

### Admin app (separate website for our team)
- Overview of sales, fees, buyers and problems; one review queue
- Stores: approve, suspend, add funds, check connections
- **Add a startup** ourselves, with its offer and starting money. The founder takes over by signing in with their email
- **Add a partner store**, with ready settings for Ajio, Myntra, Flipkart and Amazon
- Order search with a full timeline, messages from people, a second person for large manual payments, a daily bank match, and a System page
- Withdrawals with a pause-all switch, gift cards, deals, campuses, people, reviews, growth figures, monthly files for the accountant, activity log

### Mobile app (iOS and Android)
Everything a shopper can do on the website except passkeys: startups and what they sell, buying at a stall by scanning its QR code in the app, stall orders, wallet, sharing rewards, updates, messages to our team and deals. Founders open the business app in the browser. A phone’s own camera opens our codes on the website, not in the app, until the domain is set up for app links. The app has been checked only as a browser preview, never on a real phone or in a store.

### Deals from other shops
Our team pastes a message with a shop link into the admin app. We pick out the name, price and coupon and follow the link, and the deal goes live only after someone presses Publish. Reading deals from Telegram was dropped in January 2027.

### Big stores
| Store | Through | Shoppers may get | In the mobile app |
|---|---|---|---|
| Ajio, Myntra | INRDeals | Cashback | Yes |
| Flipkart | INRDeals | Points for gift cards, not cash | Yes |
| Amazon | Amazon Associates | Nothing (its rules) | No |

Rules were read in December 2026 and can change. Gift cards are bought and sent by hand. Deals at these stores open through our own link, if the store's link can open product pages.

### Running it
Development, testing, staging and production are kept apart: each database is labelled, production refuses sample data and test payments, and a report shows what is made up. Nothing is ever deleted to clean up; samples can be hidden and put back. See ENVIRONMENTS.md and METRICS.md.

Deployment to one server with one command, https, daily backups that are checked, a monthly practice restore, encrypted copies elsewhere, restore steps, alerts to the team, and a `launch-check` list. Runs on Windows with a double-click.

## 8. How it's built
| Part | Technology |
|---|---|
| `apps/api` | Node 22, TypeScript, Fastify 5, PostgreSQL, zod. About 110 endpoints. Port 4000 |
| `apps/web` | Next.js 16, React 19. Shop and wallet. Port 3000 |
| `apps/business` | Next.js 16, React 19. Cashvapas Business, for founders. Port 3002 |
| `apps/admin` | Next.js 16. Team app on its own address. Port 3001 |
| `apps/mobile` | Expo 58, React Native |
| `packages/shared` | Types, money maths, one API client used by every app |
| `packages/web-ui` | Styles, sign-in and forms shared by the two websites |
| Tests | Vitest (135 API tests) and Playwright browser tests for 10 journeys |
| Hosting | Docker Compose on one Linux server, Caddy for https |

**Shape:** one API program, one database, three apps. This is on purpose. Order, budget and wallet changes must succeed or fail together.

**Main tables:** users, sessions, passkeys, brands, offers, connections, clicks, conversions (orders), refunds, missing_orders, customers, reviews, accounts, journals, entries, payouts, topups, promotions, drops, claims, campuses, events, notifications, deal_channels, deals, gift_cards, places, orders, order_events, brand_members, products, brand_checks, tickets, approvals, takeouts, bank_days, audit_log.

### How money is kept safe
- Money is whole paise and rates are basis points (100 = 1%). Never decimals.
- Every movement is a double entry that adds up to zero, enforced by the database. Entries can't be edited.
- Repeated or simultaneous messages can't pay twice.
- Cashback unlocks only from money a store has already paid us.
- The offer's terms are fixed when the shopper clicks, so later changes don't affect them.
- Unusual withdrawals, such as ₹5,000 or more in a day, wait for a person.
- Withdrawals and account changes need a fresh identity check. Admins need a passkey once it's live.

### Outside services it's ready for
| Service | For | State |
|---|---|---|
| Razorpay | Startup top-ups | Built, tested only against a stand-in |
| RazorpayX | UPI withdrawals | Built, tested only against a stand-in |
| WhatsApp (Meta) | Sign-in codes, updates, order questions | Built, needs a business account |
| Email provider | Codes and updates | Needs an account |
| Expo and browser push | Notifications | Built, needs keys |
| Shopify, WooCommerce | Order tracking | Built, never tried with a real store |
| INRDeals, Amazon Associates | Big-store commission | Built, no approved account |

## 9. What's not done

### Not built
- Tax deduction and identity checks (waiting for a lawyer and tax adviser)
- Different fees for different startups (today one fee applies to everyone; the 8% test needs this)
- One-click Shopify app and WooCommerce plugin (founders set up webhooks by hand)
- Passkeys in the mobile app, browser extension, creator programme, campus leaderboards
- Automatic gift card buying
- Collecting deals automatically (our team adds each one)
- Changing a startup's owner email after it's added
- Deeper fraud scoring (basic checks exist)

### Known risks
- **Law:** holding cashback and startup money may fall under India's prepaid-wallet rules. Tax on cashback and sharing rewards isn't settled. Get advice before taking money.
- **Name:** CashWapas, CashWapsi and PaisaWapas already exist, and cashvapas.com is taken. cashvapas.in looked free in December. No trademark check has been done.
- **Business model:** at 2% the company can't cover its team.
- **Security:** only our own tests. No outside tester yet.
- **Affiliate terms:** stores can change what they allow. INRDeals says confirmation can take 90 days or more.
- **Team:** not filled in yet in the investor material.

### Waiting on me, the founder
1. Finish the INRDeals application (signed up, form not submitted) and join Amazon Associates.
2. Form the company, settle the name, buy a domain.
3. Open Razorpay, RazorpayX, email and WhatsApp accounts.
4. Talk to a payments lawyer and a tax adviser.
5. Let GitHub accept one small file (`ci.yml`), so its automatic checks pass again. The newest code is on the `windows-start-test` branch. The main branch still has the older Pehla version.

## 10. The plan
**Step 1: go online** for people we know: company, domain, Indian server, email, advice, one real ₹500 top-up and ₹100 withdrawal, one real store connected.

**Step 2: pilot.** One campus, 10 startups, 300 buyers, 8 weeks. At least 4 startups that sell only in chats.

| What we must learn | Our target |
|---|---|
| Buyers who return within 60 days | 30% |
| Orders tracked without help | 95% |
| Startups that pay in again | 50% |
| Outside buyers for each campus buyer | 1 |
| Startups that accept an 8% fee | Half |

**Stop and rethink if** fewer than 15% of buyers return, or startups won't pay in a second time. The targets are our own, not an industry standard.

**Step 3: fix the fee** using what the pilot shows.

**Step 4: raise money.** A grant or incubator before the pilot (for example Startup India Seed Fund, up to ₹20 lakh, conditions apply). Angels and pre-seed funds after it. An investor deck and a three-year financial model exist.

**Not yet:** app stores, more campuses, or many new features, until buyers come back by themselves.

## 11. Decisions I need help with
1. Which campus and which ten startups first, and how do I sign them up?
2. Should the fee start at 8% for half the pilot startups?
3. Should big stores be part of the launch, or wait?
4. Keep the name Cashvapas, given the similar names?
5. How do we get buyers beyond campus without spending much?
6. What is the smallest version we can put in front of real people this month?
7. How do we stop fake orders between friends without annoying real shoppers?

## 12. How to write prompts for Claude Code
Claude Code can read all the code, so describe the **result**, not the files. Use one prompt for one feature. Simple words are fine.

```text
GOAL: what a person should be able to do, in one or two sentences
WHO: shopper / founder / our team
WHY: which pilot question or business problem this helps
HOW IT SHOULD WORK: the steps a person takes, one per line
RULES: limits, amounts, who can do it, what must never happen
WHEN THINGS GO WRONG: repeats, cancellations, returns, bad input
NOT INCLUDED: what to leave out for now
DONE WHEN: what I should see working

Read CLAUDE.md and the code this touches first. If a product decision is
missing, ask me before coding. Test it, run it, look at the screens, and tell
me plainly what you could not verify.
```

**Example**
```text
GOAL: Let our team set a different fee for each startup.
WHO: our team
WHY: the pilot must test whether startups accept 8%.
HOW IT SHOULD WORK: on a store's page in the admin app, press "Change fee" and
enter a percentage. The "Add a startup" form has the same field.
RULES: 0% to 20%. Visits already made keep the old fee. Founders see their own
fee in Cashvapas Business. Record who changed it and when.
WHEN THINGS GO WRONG: cashback, sharing and the fee together can't pass 90%.
NOT INCLUDED: different fees for each offer.
DONE WHEN: two startups with different fees each show the right split on a
₹1,000 order.
```

### Rules every feature must follow
- Money stays in whole paise, and balances change only through the ledger.
- Anything that moves money needs tests for repeats, simultaneous requests and returns.
- Team pages go only in the admin app, and team actions are logged.
- Website and mobile app share one API client.
- Wording is plain and short. Screens must work at 320px wide and with a keyboard.
- Follow each store's and platform's terms. No copying other people's content without permission.
- Never put passwords, tokens or API keys in a chat or a prompt.

## 13. Words we use
| Word | Meaning |
|---|---|
| Brand or startup | A seller on Cashvapas |
| Partner store | A big store that pays us commission |
| Cashvapas Business | The founder's app. The API still calls it `studio` |
| Offer | Cashback terms: rates, return window, budget |
| Drop | A short, limited offer with higher cashback |
| Click or visit | A shopper going to a store through us |
| Conversion | An order we were told about |
| Funds | Money a startup has added in advance |
| Postback | A message from an affiliate network about a sale |
| Backed | Startups a shopper has bought from |
