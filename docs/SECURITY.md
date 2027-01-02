# Security and privacy

What we protect, how, and what we hold about people. Weaknesses that are still open are **not** listed here, because this repository can be read by others. The founder has them in a separate file. Found something? Write to the address on the help page, not in a public issue.

## What could go wrong, and what stops it

| Who or what | Could try to | What stops it | Checked by |
|---|---|---|---|
| A shopper | Be paid for orders that never happened | Only the seller's yes or our team creates cashback. Silence never pays. A scan, an amount or a payment reference earns nothing | `orders`, `startups` tests |
| A shopper with many accounts | Farm offers, drops or reports | One waiting order per startup, limits per person, large or unusual withdrawals wait for a person, and patterns are shown to the team | `money`, `rules`, `safety` tests |
| A startup | Invent sales | It pays the cashback and our fee from money it already added. No cashback on its own or its employees' purchases | `orders`, `startups` tests |
| A startup | Read another startup's customers, orders or money | Every founder address finds the startup from who is signed in, never from what they send | `access` tests try every address as each kind of person |
| An employee | See costs or change offers, money or the team | `mySales` opens only sales. Everything else refuses them | `access` tests |
| A shopper or startup | Use admin | Each admin address names a permission. The shop and business apps don't even forward admin addresses | `access` tests and `e2e/access.mjs` |
| Someone on our team | Move money alone, or cover their tracks | Passkey, a fresh check for money and people, a second person for large amounts, and a record nobody can edit | `safety` tests |
| Someone with a stolen session | Withdraw or change sign-in | A fresh code or passkey for both. Each person can see and end their sessions | `e2e/auth.mjs` |
| Another website | Act for someone signed in | Same-site cookies and a check of where each change came from | `api` tests |
| A fake store message | Create an order | Signatures, compared in constant time, and a repeat does nothing | `connect` tests |
| Someone photographing a code | Claim cashback | A printed code is public and worth nothing. A seller's code works once, for 15 minutes, and the seller still confirms | `rules` tests |
| A crash or a double tap | Pay twice | Each movement has one reference, and the database refuses it again | `stress` tests |
| A bad photo | Attack the server or leak a location | Size limits, and every photo is redrawn, which removes hidden data | `connect` tests |
| A browser's notification address | Make our server call another address | Only the real push services are accepted | `api` tests |

## Hardening in place
- Sign-in codes last ten minutes, are stored as fingerprints, and have limits on tries. The team needs a passkey in production, and its sessions last 12 hours at most.
- Session tokens are stored as fingerprints, in cookies scripts can't read.
- Store secrets and gift card codes are encrypted. `SECRETS_KEY` can be changed without losing them.
- The app's own database sign-in can't change tables, or edit the books and the record of actions.
- Pages can't be put in another site's frame, run scripts from elsewhere, or use the camera, microphone or location.
- Requests are limited to 64 KB, apart from photos at 10 MB.
- Request logs leave out sign-in headers and the secret in a seller's code.
- A server refuses to start with missing keys, sample addresses, or settings that don't fit its environment.

## What we hold about people

| What | Why | Who sees it | How long |
|---|---|---|---|
| Email or phone number | Signing in | The person, our team | Until they delete their account |
| Campus | Showing what's near | The person, our team | The same. A campus picked on the home page stays in their browser |
| Visits to stores | Matching an order to a person | Our team | Not linked to them after 13 months, unless an order came from it |
| Orders: amount, date, items, place | Cashback, returns and disputes | The seller sees an order and a customer number, never a name or contact | Kept without the name after deletion, because the books need them |
| UPI reference, if given | Helping the seller find the payment | The seller, our team | Until the account is deleted |
| UPI ID | Sending withdrawals | Our team, Razorpay | With the payment record. *Adviser to set a limit* |
| Messages to our team | Answering | The person, our team. Private notes stay with the team | Their text is removed with the account |
| Reviews | Shown on the startup's page | Everyone, without a name | Text removed with the account |
| Devices and sessions | Signing in and notifications | The person | 270 days unused, or when they sign out |
| An unfinished startup application | Carrying on later | The founder | 60 days |
| A founder's contact details and our checks | Approving startups | Our team. Shoppers see only what the founder publishes | While the startup exists. *Adviser to set a limit* |
| Patterns | Finding abuse | Our team | Kept with the decision. *Adviser to set a limit* |
| Record of our team's actions | Accountability | Admins | Kept. It can't be edited |
| Messages from stores | Finding a lost order | Our team | 90 days, without delivery or contact details |

**Nobody else gets it**, except Razorpay (UPI ID and amount), the email and WhatsApp senders (address and message), the phone makers' push services (the message), and a big store's network (a random visit number).

**What people can do themselves:** download everything in Account, fix it, sign out other devices, turn off messages, and delete the account. Deletion explains first what they give up.

## Questions for a privacy lawyer
Not answered by code, and not claimed to be.
1. Under the Digital Personal Data Protection Act and its rules: is our notice enough, where do we need consent, and from which date does each duty apply to us?
2. Students can be under 18. Do we need an age limit or a parent's consent? Today we don't ask for an age.
3. How long must we keep payment records, UPI IDs and founder checks, and when must we delete them?
4. Who is our contact for complaints, and how fast must we answer?
5. If data leaks, whom do we tell, and by when?
6. Do our contracts with the server, email, WhatsApp and payment companies cover personal data?
7. As an e-commerce marketplace, what must we show about each seller, returns and complaints?

Money and tax questions are in [money rules](MONEY-RULES.md#questions-for-advisers).

## Checks we run
| Check | When |
|---|---|
| Types and every API test | Before each change is finished |
| Every address tried as each kind of person | The same, in `access.test.ts` |
| Known weaknesses in packages: `pnpm audit --prod` | Each month, and before a release |
| Secrets in the code | Before each push. `.env` files are never saved |
| An outside tester | Before strangers use it. **Not done yet** |
