# Big stores
Stores such as Ajio, Myntra, Flipkart and Amazon pay a commission when someone buys through your link. That is how CashKaro earns. Here you add each one in the admin app, under **Stores**, then **Add a partner store**. Nothing earns until your own account is approved and you enter its link or ID.

## What each store allows
Read in December 2026. These rules change, so read the current terms before you go live.

| Store | Through | Shoppers may get | In the mobile app |
|---|---|---|---|
| Ajio | [INRDeals](https://inrdeals.com/campaigns/ajio-affiliate-program) | Cashback | Yes |
| Myntra | [INRDeals](https://inrdeals.com/campaigns/myntra-affiliate-program) | Cashback | Yes |
| Flipkart | [INRDeals](https://inrdeals.com/campaigns/flipkart-affiliate-program) | Points only | Yes |
| Amazon | [Amazon Associates](https://affiliate-program.amazon.in/help/operating/participation) | Nothing | No |

The app enforces the Amazon rows for any amazon address, whatever you choose in the form. For other stores it does what you choose, so choose what the terms allow.

## Ajio, Myntra and Flipkart
1. Join [INRDeals](https://inrdeals.com/publisher) as a publisher and get each store approved.
2. Ask them for a link that takes a sub ID and a product address, and whether they can send a postback for every sale. Without a postback, orders can't be counted here.
3. In the admin app, pick the store, paste the link with `{click}` and `{url}` in place, and enter the commission and what shoppers get. If the commission varies by product, enter the lowest, or some orders will lose money.
4. Give INRDeals the postback address, then run the test. The store stays hidden until a test sale arrives.
5. When they pay you, press **Add funds** on that store. Cashback and points unlock only from money you have received.

We have not tried this with a real INRDeals account. The field names in their postback may need changing in the form.

## Amazon
1. Join [Amazon Associates](https://affiliate-program.amazon.in) with your website's address.
2. In the admin app, pick Amazon and enter your tracking ID, such as `yourname-21`.

It goes live at once. Amazon doesn't tell us who bought, so its sales show only in Amazon's own reports. The pages show the notice Amazon asks for, and leave out prices.

## Points and gift cards
- One point is worth one rupee on a gift card. Points sit in separate accounts in the ledger, so they can't be withdrawn as money.
- Shoppers swap them 100 at a time in the wallet. The request appears under **Gift cards** in the admin app.
- You buy the card, then enter its code. The code is stored encrypted, and only that shopper can open it. If you can't get one, return the points.
- Check that the gift card's terms let a business give it to customers.
