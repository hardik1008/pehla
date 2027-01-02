# Runbooks

What to do when something needs a person. Each one starts with how you find out. Commands run from `deploy/` on the server. Setting the server up, updating and restoring are in [DEPLOY.md](DEPLOY.md).

## Who owns what
Fill these in before the pilot. One person can hold several, but **money** and **engineering** need two names each.

| Area | Owner | Stand-in | Looks at it |
|---|---|---|---|
| Startups and offers | *not named* | *not named* | Daily |
| Messages and disputes | *not named* | *not named* | Twice a day |
| Withdrawals, top-ups, bank match | *not named* | *not named* | Daily |
| Server, backups, releases | *not named* | *not named* | Alerts, and weekly |
| Law, tax and privacy | *not named* | *not named* | Monthly |

## How bad is it?
| Level | Means | Answer within | Example |
|---|---|---|---|
| 1 | Money is wrong, data leaked, or nobody can use it | 15 minutes, at any hour | The books don't add up |
| 2 | An important part is broken for many people | 1 hour in the day | Nobody can withdraw |
| 3 | Broken for a few, or there's another way | 1 working day | A photo won't upload |

For level 1 and 2: one person leads and writes down the times. Stop the damage first, and find the cause after. Write a short note within three days: what happened, who was affected, why, and what changes.

## Alerts
They go to the addresses in `ADMIN_EMAILS` and, if set, `ALERT_WEBHOOK`. They also show in **System** in the admin app.

| Alert | First step |
|---|---|
| The books don't add up | [Money is wrong](#money-is-wrong) |
| Our books and Razorpay's differ | [Money is wrong](#money-is-wrong) |
| Someone may have been paid twice | [Money is wrong](#money-is-wrong) |
| A top-up doesn't match what we asked for, or a payment we don't know was refunded | Find it at Razorpay by its number. Don't credit anything until you know whose it is |
| Razorpay won't accept our withdrawals | [Withdrawals are stuck](#withdrawals-are-stuck) |
| Withdrawals are waiting for you | Open **Withdrawals** and decide each one |
| Requests are failing | [The site is down or failing](#the-site-is-down-or-failing) |
| A background job keeps failing | `docker compose logs --since 1h api`, then the same page |
| Messages aren't being delivered | Check the email or WhatsApp account. Messages are tried again by themselves |
| Backups have stopped, aren't reaching the other place, or a practice restore failed | `docker compose logs backup offsite`. Check free space with `df -h`. Don't release anything until a backup has worked |
| Many missing orders at one startup | Its store connection may be broken. See its page in **Stores** |

An outside monitor must watch `/api/readyz`, because a server that's off can't send an alert.

## The site is down or failing
1. `docker compose ps`. Is everything running? `docker compose logs --since 15m api web db` shows why not.
2. `df -h`. A full disk stops the database. Free space by removing old **images** (`docker image prune`), never backups or the database.
3. Started after an update? Go back: check out the last version and run `./deploy/start.sh`. Updates to the database only add, so the older version still works.
4. Database won't start? Don't delete its volume. Keep a copy, then restore the newest backup beside it.
5. Once it's back: **System** shows jobs running, and one test order works.

## Money is wrong
1. **Pause all** in Withdrawals. Nothing else first.
2. Don't fix a balance by hand in the database. Entries can't be edited, and a correction is a new one.
3. Note the account numbers from the alert. Find their last movements in the order's or startup's history.
4. Compare with Razorpay for the same days under **Bank match**.
5. Decide the correction with a second person. Write down who, what and why.
6. Resume only when the check passes, and both of you agree.

## Withdrawals are stuck
| Shows | Do |
|---|---|
| Waiting for a person | Look at the reason. Send it or refuse it with a reason |
| No clear answer for 20 hours | Look the number up at Razorpay **first**. Mark it paid only if it was paid. Marking it failed gives the money back to the wallet, so a mistake pays twice |
| Keys refused | Check that they weren't changed and that the server's address is allowed |
| Not enough in the account | Add money to RazorpayX. Waiting ones go by themselves |

## Someone's account was taken over
1. Block the person in **People**. That ends their sessions.
2. Hold any withdrawal that is waiting.
3. Check where they came from in **Patterns**, and look for the same UPI ID elsewhere.
4. Help the real owner sign in with their own email, then unblock.

Was it someone on **our team**? Remove their role first: they lose access at once. Read their lines in **Activity**.

## A key or password leaked
1. Make a new one where it came from, then put it in `deploy/.env` and run `./deploy/start.sh`.
2. Turn the old one off. Removing it from the code isn't enough: history keeps it.
3. `SECRETS_KEY` has its own steps in [DEPLOY.md](DEPLOY.md#changing-secrets_key). Changing `APP_KEY` cancels sign-in codes that are on their way.
4. Look for anything done with it since it leaked.

## Personal data leaked
1. Level 1. Close the hole, and keep the logs.
2. Write down whose data, which kinds and from when to when.
3. Call the privacy lawyer the same day. The law may set a time for telling people and the authority.
4. Tell the people affected in plain words: what happened, what it means for them, and what to do.

## A seller cheats, or looks like it
1. Open their page and **Patterns**. A pattern is a reason to look, not proof.
2. Ask them, and give them a chance to answer.
3. If it's serious, suspend with a reason. Their page disappears, waiting cashback is held, and they can appeal.
4. Decide each waiting order. Customers who really paid should get their cashback.

## Support
| Comes in by | Where | Answer within |
|---|---|---|
| Help in any app | **Messages** | 1 working day |
| A missing order | **To review**. The seller has 72 hours first | 2 working days after it reaches us |
| An appeal | **Messages**, topic Appeal. Someone else than the person who decided | 3 working days |
| A stall that can't take orders | A phone number that isn't set up yet | 15 minutes while the stall is open |

1. **Take it**, so two people don't answer.
2. Look at the order's history before asking the customer anything.
3. Answer in plain words. Say what happens next and when.
4. Put anything private in a note to the team, not in the answer.
5. Close it with how it ended. Count the reasons each week: the most common one is the next thing to fix.

Never ask for a code, a password or a full bank number.

## Each week
- Startups low on funds, and orders waiting more than a day.
- Open **Patterns**, and messages older than two days.
- **System**: backups, the last practice restore, and free space.

## Each month
- Restore a backup yourself and check that it says `books: balanced`.
- `pnpm audit --prod`, and install what matters.
- Who is on the team? Remove anyone who left.
- Send the accountant the month's files from **Growth**.
