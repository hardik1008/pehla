# Launch readiness

2 January 2027. Everything below was run on one Windows computer with made-up data. Nothing has been put online and no real payment was made.

## Decision: NO-GO for real money
| For | Answer | Why |
|---|---|---|
| Showing it on your own computer | **Go** | Every check passes |
| A practice on a staging server, pretend money | **Go, once there is a server** | Parts of the server setup were never run, so try them there first |
| A pilot with real money | **No-go** | The blockers below |
| A public launch | **No-go** | The same, and the pilot hasn't happened |

More code won't change the two "no-go" answers.

## Before the first rupee
| # | Blocker | Owner | Done when |
|---|---|---|---|
| 1 | Nobody has said whether we may hold people's money, or how it is taxed | Founder, with a lawyer and a tax adviser | Written answers to the [questions](MONEY-RULES.md#questions-for-advisers) |
| 2 | Terms, privacy page and the agreement with startups are drafts | Founder, with a lawyer | Approved text is in the apps |
| 3 | Razorpay has never been used | Founder opens the account, engineering tests | A full round with test keys, then ₹500 in and ₹100 out, matching the bank |
| 4 | No outside security test | Founder | An independent report, with serious findings fixed |
| 5 | No server has run it | Engineering | Staging up, a backup sent elsewhere and restored from there |
| 6 | Real email and notifications were never sent | Engineering | A real person gets a real code on their phone |
| 7 | Nobody is named for support, money and the server | Founder | The table in [runbooks](RUNBOOKS.md#who-owns-what) is filled in |
| 8 | Keys that were ever shared outside a password manager | Founder | New ones made, old ones turned off |
| 9 | Pilot limits aren't agreed | Founder | A yes to the [limits](PILOT.md#limits) |

## Journeys
Automated browsers went through each one in the real apps, against a real database.

| Journey | Result | Evidence |
|---|---|---|
| Find a startup, read the terms, filter | Pass | `e2e/explore.mjs`, `smoke.mjs` |
| Sign in with a code or passkey, end sessions | Pass | `auth.mjs` |
| Buy on a website, earn, unlock, withdraw | Pass, with stand-in payments | `smoke.mjs`, `money.mjs`, API tests |
| Scan a stall, enter a bill, pay, confirm, return | Pass | `scan.mjs`, `mobile-stall.mjs` |
| The seller shows a code and the customer approves | Pass, web and phone app | `rules.mjs`, `mobile-stall.mjs` |
| Pay now, collect later in parts | Pass | `rules.mjs` |
| Apply, get asked for changes, send again, go live | Pass | `onboard.mjs`, `rules.mjs` |
| Connect Shopify or WooCommerce | Pass, with sample messages | `stores.mjs` |
| An employee sees only sales, and a startup only itself | Pass | `access.mjs`, `access.test.ts` |
| Missing order, dispute, message, appeal | Pass | `platform.mjs`, API tests |
| Admin: approvals, patterns, second person, bank match | Pass | `platform.mjs`, `rules.mjs`, `money.mjs` |
| Awful content, tiny screens, a failing server | Pass | `stress.mjs` |
| A brand-new, empty database | Pass | `empty.mjs` |
| A real stall, a real phone, a real bank | **Not tried** | |

| Check | Result |
|---|---|
| API tests | 215 of 215 pass |
| Browser suites | 19 of 19 pass |
| Types, and production builds of the three websites | Pass |
| Books after every money test | Add up to zero |

## Speed
`tools/load` fills a throwaway database with 20,000 people, 400,000 visits, 120,000 sales and 40,000 stall orders, then asks the API as many people at once. Test and server shared one laptop, so a real server will differ.

**The limit we agreed with ourselves:** with 50 people at once, 95 in 100 answers within 300 ms for reading and 600 ms for writing, and no failures.

| Action | 50 at once: 95% under | 200 at once: 95% under |
|---|---|---|
| Explore | 74 ms | 307 ms |
| Search | 54 ms | 280 ms |
| Filters | 31 ms | 292 ms |
| Products | 35 ms | 149 ms |
| A startup's page | 85 ms | 367 ms |
| A stall's code | 44 ms | 187 ms |
| Wallet | 89 ms | 385 ms |
| Every order | 56 ms | 271 ms |
| Founder's home | 83 ms | 370 ms |
| Founder's orders | 144 ms | 568 ms |
| Start a visit | 111 ms | 273 ms |
| Place a stall order | 225 ms | 601 ms |

- **50 at once: passes.** None of about 71,000 requests failed.
- **200 at once: nothing fails, but six are slower than we want.** 200 people pressing in the same instant is far beyond the pilot.
- The heaviest queries were looked at one by one. Each finishes in under 25 ms, and no new index was needed.
- Not measured: page loading on a slow phone network, hours of steady use, and the background jobs under load.

## Backup and going back
| Rehearsal | Result |
|---|---|
| A copy of a real local backup started as a separate database | 271 people, 517 orders and 3,539 ledger entries, adding up to zero |
| The two newest updates applied to that copy | 3 seconds. The same counts, still zero |
| The version before this one, on the updated tables | 197 of its 198 tests pass. The other looks for a deploy file that wasn't copied for the rehearsal |
| `deploy/restore.sh` and encrypted copies, in Docker | **Not run** |

So going back means running the older version. The database stays as it is.

## Known defects
| Level | Open | Where |
|---|---|---|
| 1 | 0 | |
| 2 | 2 | A website offer's budget can be promised twice. No cap in the app on total funds. Both are in [known issues](KNOWN-ISSUES.md) |

## Checklist for the day
**The day before**
- [ ] `launch-check` shows nothing left.
- [ ] A backup from today is in the other place, and was restored.
- [ ] Two people can sign in to admin with a passkey.
- [ ] An alert was sent on purpose and arrived.
- [ ] The outside monitor watches `/api/readyz`.
- [ ] Limits are set as agreed.

**On the day**
- [ ] One order from scan to confirmed, by our own team.
- [ ] One top-up and one withdrawal match the bank.
- [ ] Support is answering, and every stall has the number.

**That evening**
- [ ] Books and bank agree. Every order is answered.
- [ ] Decide together: carry on, slow down or stop.
