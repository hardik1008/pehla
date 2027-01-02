# Cashvapas 2.0: screen-by-screen redesign

The plan for turning one shop website into two public apps, following the Cashvapas 2.0 Product Blueprint. Each area is built, looked at and tested before the next one starts.

**Status words.** *Done*: built and tested. *Next*: agreed order, not started. *Needs the server*: the screen can't be honest until new tables and endpoints exist.

## Two apps, one system

| | Cashvapas Customer | Cashvapas Business |
|---|---|---|
| For | Students discovering and buying | Founders running the day |
| Address | `example.com` | `business.example.com` |
| Code | `apps/web` and `apps/mobile` | `apps/business` |
| First question on screen | What's good near me? | What needs me now? |
| Layout | Photographs, wide cards, sections to browse | Panels, lists, big action buttons |
| Main colour | Cashvapas red | Deep green, with red kept for things that need attention |
| On a phone | Short top bar, and four tabs along the bottom | Tabs along the bottom, in reach of a thumb |
| Shared | Type, form fields, dialogs, label artwork, sign-in, API client | The same |

Both use the same API, accounts and money rules. Neither can reach the team's admin actions.

## Shared design system

It already exists in `packages/web-ui/src/base.css`. We extend it instead of replacing it.

| Part | Rule |
|---|---|
| Type | Anek Latin, one variable font. Ready for Hindi through its sister font |
| Colour | Named values only (`--ink`, `--soft`, `--line`, `--wash`, `--good`, `--redtext`), each with a dark version |
| Spacing | `--gut` for page edges, 12 to 26 px inside panels |
| Buttons | `.btn`, with `big`, `small`, `ghost`. At least 44 px tall. Labels say what happens |
| Inputs | `Field` with a label and, if needed, one hint. Never a placeholder as the only label |
| Status | A dot and a word, never colour alone: Selling, Being checked, Needs attention |
| Dialogs | `useConfirm` before money or account changes |
| Empty | Says why it's empty and gives the next step |
| Loading | Says what is loading |
| Error | Says what went wrong and offers a way on |

## Cashvapas Business

| Screen | Today | Redesign | Status |
|---|---|---|---|
| Sign in | The shop's page | Its own, with what selling here involves | Done |
| Onboarding | One long form, and a link is compulsory | Four short steps, starting with how they sell. No website needed | Done |
| Dashboard | 30-day totals, then charts | What needs an answer, quick actions, a first-sale checklist, today, then trends | Done |
| New sale | A small form above the orders list | Its own screen with two large fields | Done for chat and in-person codes |
| Orders | One list | Waiting for an answer first, then the latest orders with a status filter | Done |
| Offers and drops | Nine fields at once | Three fields and a worked example. The rest under "More options" | Done |
| Money | At the bottom of the overview | Its own screen: funds, top-ups and what each order costs | Done |
| Your page | One tab | Photos, reviews, numbers and how shoppers see it | Done |
| How you take orders | One tab | Its own screen, with the number or username already filled in | Done |
| Help | Nothing for founders | Common questions and how to reach us | Done |
| Edit business details | Not possible | Edit name, pitch, story and category | Needs the server |
| Verification | A manual yes or no | A list of what was checked and what is missing | Needs the server |
| Team | One person per business | An owner, and employees who only enter sales. Manager and read-only roles wait for a decision | Done for owner and employee |
| Catalogue | None | Products and services with price, photo and availability | Needs the server |
| QR codes | None | A code for each place, ready to print | Done. Scanning needs the customer screens |
| Customers | Numbers only | Repeat buyers by customer number, never by name | Needs the server |
| Statements | None | Monthly statement and invoices | Needs the server |

Screens that need the server are left out of the app until they work. We don't show empty promises.

## Cashvapas Customer

| Screen | Today | Redesign | Status |
|---|---|---|---|
| Home | Large hero, then a grid | Search and campus first. Then New on campus, categories, drops and offers, all from real data. The picture is the next real customer numbers | Done |
| Home with no startups | "Try another category" | Explains that the campus is being set up, and invites founders | Done |
| Navigation | Discover, Backed, Wallet, Updates | Home, Explore, Rewards, Profile. Tabs along the bottom on phones | Done. Rewards is called Wallet |
| Explore | Filters on the home page | Its own page: search, category, campus, kind of seller and highest cashback | Done |
| Business page | Photos and an offer box | Adds products, what we checked, clear terms before the button, story and reviews | Done |
| Rewards | Wallet | Pending, ready, points and withdrawals kept apart, with a timeline for each in-person order | Done. It is called Wallet, the name people know |
| Profile | Account | Orders, saved startups, reviews, campus, privacy and support in one place | Done |
| Referrals | Share links on offers | A page of what sharing earned | Done |
| Notifications and support | A list and an email address | Grouped updates, and help next to each order | Done |
| Products and services | None | Product pages with price and availability | Done |
| Scan to buy | None | Scan, check the bill, show the code, track | Done |
| Price, distance and availability filters | None | In Explore | Price and availability are done. Distance waits for real locations |

"Near you" and "Popular this week" wait for locations and for enough real orders. We won't fake either.

## Offline orders

Order, payment evidence, fulfilment and reward each keep their own status, as the Blueprint asks. [The order engine](ORDERS-DESIGN.md) is built in all three apps: the customer scans a code at the stall, enters the bill and pays the seller, and the seller confirms. A real trial at a stall comes before wider use. Someone who sells in a chat uses the six-letter code:

1. The shopper opens the startup's page and gets a code.
2. They show it and pay the founder directly.
3. The founder enters the code and the amount in **New sale**.

## Where sample data could leak

| Source | Kind | What we do |
|---|---|---|
| Three invented startups and customer numbers on the home page | Demo, hardcoded | Removed. The section now uses real startups and is hidden when there are none |
| The large picture on the shop home, the phone app and link previews | Artwork that showed invented brands | Replaced. The home page shows three real startups, or plain artwork with no names until there are three. The app and link previews use the plain artwork |
| "Example order" on the home page | An illustration, labelled as an example | Kept |
| `seed.ts` and its photos | Demo | Kept for development. It refuses to run in production |
| `/demo-store`, `/dev/*`, automatic sign-in | Development | Kept. Unavailable in production |
| Test fixtures and stand-in services | Test | Kept |
| Dashboard figures | Real, from the database | No change |

No database records are deleted by this work. Any cleanup of a real database needs its own plan, a tested backup and the founder's approval.

## Order of work

1. **Business app** on today's features. *Done.*
2. **Customer home, navigation and explore.** *Done on the web. The phone app has the same pages with its own four tabs: Discover, Backed, Wallet and Profile.*
3. **Customer business page, rewards and profile.** *Done.*
4. **Business profile editing and verification.** *Done. New names and links wait for our team, and each check we made is recorded and shown. We keep no copies of ID documents. Team access is done, for the startup and for our own team. See [three apps](THREE-APPS.md).*
5. **Order engine, QR codes and staff sales.** [Design approved](ORDERS-DESIGN.md). *Done in all three apps. A trial at one or two real stalls is next.*
6. **Catalogue and product pages.** *Done.*

## Decisions to confirm

The first two are built with a careful default: a new name or link waits for our team, and "What we checked" lists only what someone on the team recorded, with the date.

| Decision | Affects |
|---|---|
| Which profile changes need another check by our team? | Editing business details |
| What exactly does "Verified" mean, and who decides? | Verification, trust signals |
| Do startups need a manager role, or people who can only look? | Team |
| Can people who aren't students join a campus? In-person orders are open to anyone signed in | Customer sign-up and campus pages |
