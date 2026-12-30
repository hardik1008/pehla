# Deals from Telegram channels
A bot reads posts in channels it was added to and puts the ones with a shop link in front of the team. Someone checks each deal in the admin app and publishes it. It then shows on the shop's Deals page until it ends.

## Set it up once
1. In Telegram, open **@BotFather**, send `/newbot`, and pick a name. It gives you a token like `123456:ABC...`.
2. Put it in `apps/api/.env` (or `deploy/.env` on the server) as `TELEGRAM_BOT_TOKEN=...` and restart. Treat it like a password: never send it to anyone or commit it.
3. In your channel, open Administrators, add the bot by its username, and give it as few rights as Telegram allows.
4. In the admin app, open **Deals**. The channel appears within about 20 seconds. Turn it on.

Nobody signs in again after this. The token works until you replace it in @BotFather. If it stops working, the team gets an alert that says what to do.

## Which channels
- **Yours, or one whose owner agreed.** Only a channel's admins can add the bot, so being added is how the owner says yes.
- **Anyone else's.** The bot can't join, and there is no setting around that on purpose. Ask the owner. With their permission you can also use **Paste a post** on the same page.

We don't sign in to a personal Telegram account to read channels. [Telegram's licensing terms](https://telegram.org/tos/content-licensing) forbid using people's posts for anything beyond ordinary use of Telegram, with a narrow exception for running a bot, app or client, and expect you to respect the copyright of whoever wrote them. [Accounts signed in through unofficial apps are put under observation](https://core.telegram.org/api/obtaining_api_id), and a saved login would open all of that person's chats. Have a lawyer check your use of other people's posts before launch.

The [API terms](https://core.telegram.org/api/terms) also restrict using Telegram data with AI, so posts are read by plain rules in `apps/api/src/deal-parser.ts`. Don't send them to a model.

## What it does
| In the channel | Here |
|---|---|
| A post with a shop link | Waits for the team, with name, price, old price and coupon filled in |
| A post without a link, or with only a Telegram or WhatsApp group link | Ignored |
| An edited post | If the words or link changed, a published deal goes back to the team |
| An edit that removes the link, such as "expired" | The deal ends |
| A deleted post | **Nothing.** Telegram doesn't tell bots. Take the deal down by hand, or let it end |
| The bot is removed | All of the channel's deals come down |

- It reads posts made after the channel is turned on. If our server is off, Telegram keeps posts for up to a day.
- One post is one deal, using its first link. Photos aren't copied.
- Short links are followed, so the team and shoppers see the real shop. Some big shops block this, and the page says so. If the shop is one of your partner stores and its link can open product pages, other people's affiliate tags are replaced with yours. **Tell the channel's owner before you use their posts**, because they earn from those tags. For any other shop the tag stays, so check whose it is before you publish.
- **Cashback depends on the shop.** At a partner store that takes product links, the deal's own button counts and shows what shoppers get. At other shops that are on Cashvapas, the deal points to the shop's page. Anywhere else there is no cashback.
- **Amazon deals never show a price**, and never appear in the mobile app. Its rules are in [big stores](BIG-STORES.md).
- One token, one server program. Two programs reading with the same token will clash, and so will a webhook.

## Try it without Telegram
```
node e2e/fake-telegram.mjs     # prints two settings for apps/api/.env
pnpm dev
node e2e/deals.mjs
```
