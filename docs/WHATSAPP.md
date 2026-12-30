# Turning on WhatsApp

People sign up with a mobile number, get their code on WhatsApp, and can agree to updates there. Without these settings, production offers email sign-in only.

1. Create a Meta business app, add WhatsApp, verify the business and register a sending number.
2. Set `WHATSAPP_TOKEN` (a system user token), `WHATSAPP_PHONE_ID`, `WHATSAPP_ACCOUNT_ID`, `WHATSAPP_APP_SECRET` and a `WHATSAPP_VERIFY_TOKEN` you make up.
3. Set `WEB_ORIGIN` to the live site, then run `pnpm --filter @cashvapas/api whatsapp-templates`. Meta must approve each template before it can be sent.
4. Point the app's webhook at `https://<api>/v1/whatsapp/webhook` with the same verify token, and subscribe to `messages`.

Sellers who sell in chats get "Did you get this order?" with Yes and No buttons (`order_claimed`). Their answer comes back through the webhook in step 4 and counts only from the phone number on the startup's account.

Meta charges per message. Updates go only to people who ticked the box, stop when they reply STOP, and follow the same topic switches and quiet hours as push. Check the current Graph API version before launch (`WHATSAPP_VERSION`).

# How sign-in is protected
- Codes are random, stored only as keyed hashes, last ten minutes, work once and die after five wrong guesses. Each works only in the browser or app that asked for it.
- One number or inbox can be sent five codes in ten minutes and twenty a day. Only Indian mobile numbers are accepted.
- Passkeys can't be phished or replayed. In production, admins can't use admin pages without one.
- Withdrawals, API secrets and account changes need a check from the last ten minutes, so a stolen session can't move money.
- Sessions last 30 days, or 14 unused. Admin sessions last 12 hours. People can see their devices and sign them out.
- New sign-ins and account changes send an alert.

Known limits: passkeys work on the website, not yet in the mobile app. Mobile numbers get reassigned, so a new owner of an old number could sign in to its account; ask people to add an email and a passkey.
