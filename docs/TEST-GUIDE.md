# Test everything yourself

For a local copy with sample data (`pnpm local`). No real money, messages or people are involved. Allow about an hour and a half.

## Sign in
No passwords. You get a 6-digit code, and it shows on the page.

| Who | Address | How |
|---|---|---|
| Student | `http://localhost:3000` | Opens as `student@campus.example` |
| Our team | `http://localhost:3001` | Opens as `admin@campus.example` |
| Startup, Tapri Labs | `http://localhost:3002` | Press **Sign out**, choose **Email**, type `founder@campus.example`, press **Email me a code**, enter the code. Don't refresh before you finish |
| Somebody new | The shop or business page | The same, with any made-up address ending in `.example`, such as `neha@mail.example` |

All three stay signed in next to each other, so keep three tabs open. To be two shoppers at once, use a private window.

**If something looks wrong,** note the address, what you pressed and what you expected, and take a screenshot.

## Part 1: one stall sale, through all three apps
| # | As | Do | You should see |
|---|---|---|---|
| 1 | Startup | **QR codes** → add a place called "Main gate" | A printable code, and **See what customers see** |
| 2 | Student | Press **See what customers see**. It opens in the shop, where you're the student | Tapri Labs, Main gate, and the offer |
| 3 | Student | Type a bill of 250 and continue | "Waiting for the seller" and a six-letter code |
| 4 | Student | Press **I've paid** | "You said you paid". It must **not** say the seller received it |
| 5 | Startup | **Orders** | The same bill, waiting |
| 6 | Startup | Confirm a different amount, 200 | The order waits for the customer |
| 7 | Student | Agree to ₹200 | "Received by the seller", cashback on its way |
| 8 | Student | **Wallet** and **Orders** | The cashback under "On its way", and the order |
| 9 | Startup | **Money** | Funds are lower by the cashback and our fee |
| 10 | Our team | **Orders**, search the six letters | The same order, with each step and who did it |
| 11 | Startup | Mark the order returned | Your funds go back up |
| 12 | Student | **Wallet** | The cashback is cancelled |

## Part 2: the seller shows a code
Finish or cancel Part 1's order first: a shopper can have one waiting order at each startup.

| # | As | Do | You should see |
|---|---|---|---|
| 1 | Startup | **New sale** → **Show them a code**, type 300. If you've listed products, press **Type an amount instead** | A code on the screen |
| 2 | Student | Press **Open it here, for testing** under the code | The bill, the cashback and the terms |
| 3 | Student | Press **Yes, this is my bill** | "Waiting for the seller" |
| 4 | Startup | The screen changes by itself. Press **I got ₹300** | The student's cashback is on its way |
| 5 | Somebody new, in a private window | Open the same link | It was already used |

You can't scan with a phone here, because a phone can't open `localhost`. That test link only shows on a local or test copy.

## Part 3: a new startup, from nothing
| # | As | Do | You should see |
|---|---|---|---|
| 1 | Somebody new, business page | Choose how you sell, fill in half, press **Save for later** | It's still there after you sign in again |
| 2 | Somebody new | Finish and send | "Being checked" |
| 3 | Our team | **To review** → ask for a change, with a reason | It leaves the list |
| 4 | Somebody new | Read the reason, change it under **Your page**, send again | "Being checked" |
| 5 | Our team | Approve it | |
| 6 | Somebody new | **Offers** → **New offer**. Try a fixed amount and a smallest bill | A preview of what shoppers will see |
| 7 | Our team | Approve the offer, then add funds on its page under **Stores** | |
| 8 | Student | **Explore**, search its name | It appears once it has an approved offer, funds and a way to take orders |

## Part 4: every page
Open each one. Check that it loads, the words make sense, buttons answer, and it also works in a narrow window.

### Student, `localhost:3000`
| Page | Try |
|---|---|
| Home | Pick a campus. Search |
| Explore `/explore` | Each filter, sorting, and a search that finds nothing |
| A startup, such as `/b/humm-audio` | Terms, save, share, reviews |
| Big stores `/big-stores`, deals `/deals` | Open a store |
| Orders `/orders` | Open one. Ask for help with it |
| Wallet `/wallet` | Try to withdraw with too little. It should say why not |
| Profile `/profile`, account `/account` | Campus, devices, download your data |
| Saved `/backed`, sharing `/sharing`, updates `/updates` | Save a startup, then look |
| Help `/help` | Send a message. Answer it as our team |
| Terms, privacy | Read them. They are drafts |

Leave **Delete account** for a made-up person. It can't be undone.

### Startup, `localhost:3002`
| Page | Try |
|---|---|
| Home | The numbers and what's waiting |
| Orders | Each filter, search, open one |
| New sale `/sale` | Both ways |
| Offers | Change one, pause it, put it away, bring it back. Make a drop |
| Money | Statement, and asking to take money out |
| Products | Add a product, a service and an event. Hide one |
| Customers | Numbers only. You must never see a name |
| QR codes | Hours, address, print, replace a code. The old link must stop working |
| Your page | Photos, details, contact, hours. Hide it, check the shop, publish it again |
| How you take orders | Look only. Changing it disconnects the sample store |
| Team | Add `helper@mail.example`, sign in as them in a private window, and accept. They must not see **Money** or **Offers** |
| Help | Send a message |

### Our team, `localhost:3001`
| Page | Try |
|---|---|
| Overview | The numbers, and what needs someone |
| To review | Approve, ask for changes, refuse. A refusal needs a reason |
| Stores | Open one: history, orders, contact, record. Suspend it with a reason, check the shop, and bring it back |
| Deals | Add one, and see it at `/deals` in the shop |
| Orders, People | Search |
| Patterns | May be empty. That's right when nothing is unusual |
| Messages | Take one, leave a private note, answer, close |
| Product reviews | Remove one |
| Withdrawals | One sample is waiting. Try **Pause all** and resume |
| To approve | Appears when a typed-in payment is ₹10,000 or more. You can't approve your own |
| Gift cards, Bank match | May be empty without Razorpay |
| Growth, Campuses, Team, Activity, System | Activity should list what you just did |

## What you can't test here
| What | Why |
|---|---|
| Real payments and withdrawals | No Razorpay account yet |
| Cashback becoming ready | It waits for the return window, often 14 days |
| Real emails, WhatsApp and notifications | None are connected. Codes show on the page instead |
| Scanning with a phone camera | Needs a real web address |

To start again with fresh sample data, stop the app and run `pnpm local --fresh`. **That replaces your local data**, so copy `.local/db` first if you want to keep it.
