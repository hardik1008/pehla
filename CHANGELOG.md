# Changelog

Newest first. Each part says what people can do now. Nothing here has been put online yet.

## 2 January 2027: offer rules, counter sales and running the business (prompts 5 to 12)

**Database:** `018_offer_rules_and_operations.sql`. It only adds. Run `pnpm local` or `./deploy/start.sh` and it is applied by itself.

### Shoppers, web and phone
- Every order in one list, whether it came from a website, a chat or a stall, with where the money, the goods and the cashback are.
- Terms before buying: rate or fixed amount, smallest bill, which items, limits, and until when.
- Filters for open now, rate, how a startup sells, and category. Places with address and hours.
- Pick items on a stall bill. Scan a seller's code and say yes on your own phone.
- "I have it" when something was collected later. A notice when the internet is gone.

### Startups
- Save an application and finish it later. Send it again after changes were asked for.
- Offers with a fixed amount, a smallest bill, chosen items, a start date, a draft and a preview. Put them away and bring them back.
- Menus, events, sections and drafts. Opening hours and an address for each place.
- Show a code for a sale typed in at the counter. Hand over later, or some of it.
- Replace a printed code. Hide the page without closing the startup.

### Our team
- **Patterns**: unusual returns, reports, shared UPI IDs and more. It counts and explains. A person decides.
- Take a case, leave a private note, and close it with how it ended. A reason code on every missing-order decision.
- Approve, ask for changes or refuse with a reason that the founder sees. Change a page's category and campus.

### Underneath
- Every version of an offer's terms is kept, and a visit holds on to the one it was shown.
- The database refuses steps that make no sense, such as un-returning an order.
- The secret in a seller's code stays out of request logs. Pages can't use the camera, microphone or location.
- `tools/load` measures speed on a made-up year of business.

### Addresses added
| Who | Addresses |
|---|---|
| Anyone | `GET /v1/bills/:token` |
| Signed in | `GET /v1/my-orders`, `POST /v1/bills/:token/approve`, `POST /v1/place-orders/:id/got` |
| Owner | `GET`, `POST /v1/studio/draft`, `POST /v1/studio/brand/{contact,listing,send}`, `POST /v1/studio/places/:id/code` |
| Owner and employees | `/v1/studio/bills`, `POST /v1/studio/place-orders/:id/handed` |
| Team | `/v1/admin/risk`, `POST /v1/admin/{missing,support}/:id/take`, `POST /v1/admin/brands/:id/placement` |

## Earlier
| Change | More |
|---|---|
| Development, testing, staging and production kept apart | [Environments](docs/ENVIRONMENTS.md) |
| Three apps, stall orders, products, support | [Three apps](docs/THREE-APPS.md), [orders](docs/ORDERS-DESIGN.md) |
| Renamed to Cashvapas. Big stores and points | [Big stores](docs/BIG-STORES.md) |
