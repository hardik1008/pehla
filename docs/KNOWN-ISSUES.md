# Known issues

What doesn't work, isn't built, or hasn't been tried. Level as in [runbooks](RUNBOOKS.md#how-bad-is-it). Weaknesses that could be used against people are kept in a private file, not here.

## Before real money
See [launch readiness](LAUNCH-READINESS.md). Nothing below replaces that list.

## Product
| Level | Issue | What to do meanwhile |
|---|---|---|
| 2 | Two people who visit a website offer together can both be promised the last of its budget. The startup's balance then goes below zero and the cashback waits | Keep small budgets. Alerts and the startup's page show it |
| 2 | No cap in the app on what one startup may add, or on our total | Checked by hand each day, see [pilot](PILOT.md#limits) |
| 3 | A manager role, and one person in several startups | One owner, plus employees for sales |
| 3 | No checkout, delivery or stock counts | Shoppers pay the seller directly |
| 3 | No documents can be uploaded for checks on a founder | Our team writes down what it saw |
| 3 | "Near you" means the same campus. No distance | Each place shows its address |
| 3 | An offer on chosen items works only at stalls and in chats, not on websites | The form says so |
| 3 | No cash-register connection. "POS" means our own screens | Use **New sale** or show a code |
| 3 | The phone app is for shoppers only | Founders use the website on their phone |

## Never tried for real
| What | How it was tested |
|---|---|
| Razorpay | A stand-in we wrote |
| Email, WhatsApp, phone notifications | Stand-ins |
| Shopify and WooCommerce | Sample messages we wrote |
| The app on a real phone or in a store | In a browser |
| A server with a real domain | One computer. Parts of the Docker setup were never run, see [DEPLOY.md](DEPLOY.md#what-was-tested) |
| A stall with real customers | Automated browsers |
| A screen reader used by a person who needs one | Automatic checks and keyboard only |

## Packages
`pnpm audit --prod` lists 25 warnings (8 high). All of them are under the phone app, in tools that build it or draw its icons. None is in the server or the three websites. They go when Expo and `react-native-svg` update. Look again each month.
