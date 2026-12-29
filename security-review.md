# TicketTock security review

29 December 2026. Review only: nothing was changed in the app as part of it.

## Summary

No way was found for one user to open another user's resale orders, proof images or listings, or for a customer to use the admin area. Payment messages from anyone but Stripe are rejected.

There are eight problems to fix. Two are urgent: outdated packages with publicly known holes, and a way for someone to keep access to another person's account.

"Original code" below means the problem is also in the code we were given, so it probably affects the live site. We have not seen or tested the live site.

## Fix first

### 1. Outdated packages with known critical holes
- **Risk:** The installed Next.js (16.3.1) has published holes that can let a stranger run code on the server. The database and image packages also have serious ones.
- **Are we exposed?** The app does not appear to use the features most of these attacks need, so we found no direct way in. The image-processing hole depends on how the live server is set up. The publisher advises updating immediately either way.
- **Fix:** Update Next.js to 16.5.3, and update mongoose, sharp, zod and the smaller packages. Then run all tests.
- **Original code:** Yes, same versions.

### 2. Someone can keep access to another person's account
- **Risk:** An attacker signs up with a victim's email and their own password, without confirming the email. Later the victim uses "Continue with Google" or Apple. The app joins them to that same account and leaves the attacker's password working. The attacker can then see the victim's orders and act as them.
- **How sure:** Clear from the code. Not tried with a real Google or Apple sign-in.
- **Fix:** When Google or Apple joins an account whose email was never confirmed, remove the old password and sign out every device.
- **Where:** `auth.ts:453` and `auth.ts:693`, `app/api/mobile/auth/google/route.ts:383`, `app/api/mobile/auth/apple/route.ts:410`
- **Original code:** Yes.

## Important

### 3. Password-reset links can be shared with Facebook
- **Risk:** The Facebook/Instagram tracker loads on every page and is on by default, including the page opened from a reset email. That page's address contains the secret reset code, and trackers like this normally send the page address. The code works until it is used, for up to 30 minutes.
- **How sure:** The tracker and the code are on the same page. The sending itself was not observed, because the tracker is off on our test setup.
- **Fix:** Do not load the tracker on reset, email-confirmation, account, order or admin pages. Remove the code from the address once the page opens.
- **Where:** `components/analytics/MetaPixel.tsx`, `app/layout.tsx:224`
- **Original code:** Yes.

### 4. Passwords can end up in the page address
- **Risk:** If the page's scripts fail to load, the sign-in, sign-up and reset forms put the password in the address bar, browser history and server logs. This happened during our testing.
- **Fix:** Already done in our copy, but not live.
- **Original code:** Yes.

### 5. The notification feature can be pointed at internal systems
- **Risk:** Any signed-in user can save any web address as their "notification device", and our server will connect to it. This can be used to probe private systems.
- **How sure:** Proven locally. The server connected to a private address on the test computer.
- **Fix:** Accept only the real browser notification services (Google, Apple, Mozilla, Microsoft).
- **Where:** `app/api/push/subscriptions/route.ts`
- **Original code:** Yes.

### 6. Accounts can be deleted in the middle of a sale
- **Risk:** Deletion does not check for open resale orders. It also removes the seller's payout link, so money owed to them could get stuck. It does not ask for the password, and it leaves the person's resale orders, email and proof images behind.
- **Fix:** Block deletion while a sale, refund or payout is open, ask for the password, and clean up resale data. **Needs Omer's OK**, since it changes behavior.
- **Where:** `app/api/account/delete/route.ts`
- **Original code:** Yes. The new resale flow makes it matter more.

### 7. No limit on repeated actions
- **Risk:** One account can reserve every ticket for 30 minutes at a time without paying, again and again, which would block all sales. There is also no limit on creating listings with images, support messages (which can email the admins), password-change guesses, or the city search that uses the paid Mapbox account.
- **Fix:** Limit each user, for example to 2 or 3 unpaid reservations at once. **The reservation limit needs Omer's OK.**
- **Where:** `lib/commerce/externalResale.ts`, `app/api/location/search/route.ts`, `app/api/location/route.ts`, support and password routes

### 8. Admins sign in with only a password
- **Risk:** One stolen admin password gives access to refunds, payouts and proof images.
- **Fix:** Add two-factor login for admins. It is already on Omer's list (section 6).

## Small improvements

1. **Browser protections:** the site sends none of the standard safety headers. Add them to stop the site being shown inside another site, force secure connections and limit what gets shared with other sites.
2. **Automatic package alerts:** the automated checks currently skip security warnings. Turn them on so problem 1 is not missed again.
3. **Shorter admin sessions:** sign-ins last 30 days for everyone. Use about 12 hours for admins.
4. **Security emails:** email users when their password changes or a new sign-in method is added.
5. **Keep every proof:** a seller's new proof replaces the old one. Keep earlier versions for disputes.
6. **Delete old proof images:** set how long they are kept, for example 6 months after the event.
7. **Data download:** a user's data export leaves out their resale orders and listings.
8. **Sign-in blocking:** ten wrong passwords lock the real owner out for up to 15 minutes. Slow the attacker down instead.
9. **Before self-hosting:** the attack limits trust the visitor address sent with the request. Outside Vercel this can be faked, so set it up correctly first.
10. **Sign-up reveals accounts:** it says when an email is already registered. Use a neutral message.
11. **Hide technical details:** remove the "powered by" label and make the database and Redis status pages private.
12. **Replace shared secrets:** change the keys and passwords shared in chat, and the shared test password. Close the public test link when it is not in use.

## What was checked and is fine

| Area | Result |
|---|---|
| Another user's resale order, listing or proof | Refused, tested with separate accounts |
| Admin actions as a customer or signed out | None allowed in 50 checks |
| Fake Stripe messages | Rejected |
| Scheduled jobs without the secret | Rejected |
| Payment amounts | Set by the server; the paid amount and currency are checked |
| Refunds and payouts | Locked so they should not both happen, or happen twice |
| Proof images | File type and size checked; admins only |
| Passwords | Stored safely; changing one signs out other devices |
| Links after sign-in | Cannot send people to another site |
| Secret keys in the code or its history | None found for the common key types; only dummy ones |

## Not covered

- The live site, its server settings, and the Stripe, MongoDB and hosting accounts.
- The mobile app itself (only the server side it talks to).
- Every line of the old event-selling code. All 182 routes were mapped for access checks, but reading focused on sign-in, resale, payments, uploads and accounts.
- A real Ticketmaster transfer or a real Stripe payout.

This is not a replacement for an outside penetration test before a public launch.
