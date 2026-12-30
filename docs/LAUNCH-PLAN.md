# From finished code to a funded company

Written on 26 December 2026. The product is built. What's missing is proof from real customers, a few accounts only the company can open, and legal advice.

## Is it ready?

| | Now | What closes the gap |
|---|---|---|
| Product | Built and tested, including production builds | Nothing before a pilot |
| Deployment | One command, tested by our own checks | A server, a domain and an email provider |
| Real payments | Tested against a stand-in | Razorpay and RazorpayX accounts, then a round with test keys |
| Law and tax | Draft terms | A payments lawyer and a tax adviser |
| Security | Our own tests | An outside tester |
| Customers | None | The pilot below |
| Team | Blank in the deck | Names, roles and what each person has done |

## Step 1: online for people you know
Follow [DEPLOY.md](DEPLOY.md). `launch-check` lists what is left.

1. Form the company and pick the final name. Check the trademark, the domain and both app stores first.
2. Buy the domain and an Indian server, and set up an email provider.
3. Run `./deploy/start.sh`, add two admins with passkeys, and practise restoring a backup.
4. Ask the lawyer and tax adviser the three questions in [PAYMENTS.md](PAYMENTS.md) **before taking anyone's money**. Mention that the RBI published a draft of new prepaid-instrument rules in April 2026, and ask whether the final version affects wallets like ours.
5. Try Razorpay with test keys, then one real ₹500 top-up and one ₹100 withdrawal of your own.
6. Connect one real Shopify or WooCommerce store. Their messages have only been tested with samples we wrote.

## Step 2: the pilot
One campus, ten startups, 300 buyers, eight weeks. Choose startups that already sell every week, and include at least four that sell only in chats.

| What investors will ask | Target | Where to read it |
|---|---|---|
| Do buyers come back within 60 days? | 30% | Growth |
| Are orders tracked without help? | 95% | Growth |
| Do startups pay in again? | 50% | Growth |
| Does it spread beyond campus? | 1 outside buyer for each campus buyer | Growth, Campuses table |
| Will startups pay a higher fee? | Half accept 8% | Ask, then charge it |

The targets are ours, not an industry standard. The 60-day number needs buyers who have had 60 days, so plan for about four months from the first order to a full answer.

**Stop and rethink if** fewer than 15% of buyers come back, or startups won't pay in a second time. More features won't fix either.

## Step 3: fix the business model
In the Base version of the financial model, Cashvapas never has a month without a loss in three years. The fee is the main reason. These figures use the model's Base inputs for one mature campus, about 842 orders of ₹600 a month:

| Our fee | Startup pays on ₹600 | We keep per order | We keep per campus a month | Campuses needed to cover the year-3 team |
|---|---|---|---|---|
| 2%, today | ₹84 | ₹6.42 | ₹1,006 | 1,421 |
| 5%, in the plan | ₹102 | ₹23.99 | ₹15,812 | 90 |
| 8% | ₹120 | ₹41.57 | ₹30,617 | 47 |
| 10% | ₹132 | ₹53.28 | ₹40,487 | 35 |

"Keep per campus" includes sponsored places and a paid campus lead. The Base plan reaches 61 campuses, so 5% isn't enough and 8% could be. The total to the startup can stay the same if cashback falls: 9% cashback and sharing plus an 8% fee costs them ₹102, the same as today's 5% plan.

Test this in the pilot by giving half the startups 8% from the first day. `PLATFORM_FEE_BPS` sets one fee for everyone, so charging two different fees needs a small change first.

## Step 4: raise money
1. **Before the pilot:** a grant or an incubator, not a venture fund. The Startup India Seed Fund gives up to ₹20 lakh for proof of concept through an incubator. The company must be recognised by DPIIT, no more than two years old when it applies, and at least 51% owned by Indian promoters. Check the current rules on its site.
2. **After the pilot:** angels and pre-seed funds, with the results in the deck.
3. **Fill in the deck:** the team, the amount and the pilot results. It asks for about ₹1.28 crore for 18 months. With no customers yet, a smaller first round that pays only for the pilot is easier to defend.
4. **Lead with what others can't copy quickly:** a startup without a website can still prove its sales, because both the buyer and the seller confirm each order. Its verified numbers page can help it raise money too.

## What not to build yet
Store apps, more campuses and new features can wait until buyers come back by themselves. Every week before the first real order makes this harder to fund.
