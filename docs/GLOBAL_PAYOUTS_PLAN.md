# Global Payouts for Latin America (BR, MX, PE, AR, CO)

Status: step 1 done (currencies + per-country switch, off). Step 2 (producer
onboarding: recipient account + Stripe-hosted bank form) built for staging.
Step 2 tested on staging (MX producer ready, 5 Nov).
Step 3 (sending payouts) built for staging, see notes below. Steps 4-5 below.

## Step 3 notes (for review)
- Settlement.payoutRoute / outboundPaymentId / outboundPaymentIds.
- processSettlement: global_payouts settlements create an OutboundPayment
  from the USD financial account (STRIPE_GLOBAL_PAYOUTS_FINANCIAL_ACCOUNT, or
  the first open one) to the producer's payout method, amount in the
  settlement currency (Stripe converts). Key: settlement idempotency key +
  ':outbound:<attempt>'.
- Settlement stays 'processing' until Stripe reports 'posted' (polled on
  every hourly worker run); then ledger entries -> settled, status
  transferred. failed/returned/canceled -> settlement failed, in-flight id
  cleared, retried later with the next attempt key. No webhook yet.
- Funding is manual for now (sandbox: 'Add money'); automating it is step 4.
- Known gap: early-payout approval marks the request 'transferred' as soon
  as the payment is created (still processing for Global Payouts).

## Step 2 notes (for review)
- lib/commerce/globalPayouts.ts calls the v2 APIs with Stripe-Version
  2026-10-28.preview via rawRequest; uses STRIPE_GLOBAL_PAYOUTS_KEY when set
  (required in live), else the normal key (sandbox only).
- PromoterAccount gains payoutRoute + payoutMethodId. Global Payouts accounts
  keep transfersEnabled=false, so the existing Connect settlement worker skips
  them until step 3 adds the outbound-payment path.
- Recipient entity_type is 'individual' for now; company option to follow.
- Sandbox test bank accounts: MX 012001123456789014 (success),
  PE 99934500012345670024 (success); verification code SM11AA.
Founder approves each step on staging, and each live change.

## Why
Connect cross-border payouts from a US platform only reach US/UK/EEA/CA/CH.
Stripe Global Payouts (US platforms) reaches Mexico (MXN) and Peru (PEN) now,
and Brazil (BRL), Argentina (ARS), Colombia (COP) after private-preview access.

## Money flow
1. Buyer pays by card in local currency on Ticket-Tock's US Stripe account
   (presentment BRL/MXN/...; settles to the USD payments balance).
2. After the existing settlement hold (event end + 5 days), the settlement
   worker, for a producer whose payout route is `global_payouts`:
   a. moves the needed USD from the payments balance to the Treasury
      financial account ("Business account"),
   b. creates an Outbound Payment from that financial account to the
      producer's recipient account and bank payout method, in their local
      currency (Stripe converts USD -> local).
3. Webhooks (v2 outbound payment events) mark the settlement paid / failed /
   returned. Failed or returned payouts go back to the producer's balance
   and are retried, never resent blindly (same idempotency rules as today).

## Data changes
- PromoterAccount: `payoutRoute` ("connect" | "global_payouts"),
  `recipientAccountId` (acct_v2), `payoutMethodId` (bank account id),
  `recipientStatus`.
- Settlement: `route`, `outboundPaymentId`, `fundingTransferId`,
  `fxQuote` (rate and fee shown to admin), `failureCode`.

## Producer onboarding
- Producer picks a Global Payouts country on the payout page.
- We create an Accounts v2 recipient (configuration.recipient with the local
  bank-account capability) and send them to Stripe's hosted form
  (Account Link) to enter identity + bank details. Stripe may also email them
  (setting on in the dashboard).
- Ticket currency for their events = that country's currency
  (allowedTicketCurrencies already does this once the country switch is on).

## Safety
- Country switch `GLOBAL_PAYOUTS_COUNTRIES` (e.g. "MX,PE"); empty = off.
- Live needs a restricted API key (`STRIPE_GLOBAL_PAYOUTS_KEY`) with:
  Recipient Configuration write, Financial Accounts read, Payout Methods
  write, Outbound Payments write, Payout Intents write. Full secret keys
  don't work for these APIs in live mode.
- Idempotency key per settlement for both the funding transfer and the
  outbound payment; before any retry, look up the existing outbound payment.
- Never fund more than the settlement amount; admin alert if the financial
  account balance is short.
- Staging safety guard (DEPLOY_ENV) unchanged: sandbox keys only.

## Open questions for Stripe (founder sent)
- Confirm marketplace use case approval for Global Payouts.
- BRL / ARS / COP private-preview access (live and sandbox).
- Chile (CLP) producers: not on either list; how to pay them.
- Funding the financial account from the card-payments balance: supported
  automatically, or a manual transfer each time?

## Tests (staging sandbox)
- Stripe test bank accounts for MX and PE: success, insufficient funds,
  invalid account. BR once preview is granted.
- Event cancelled before payout: nothing is paid.
- Retry after an interrupted payout does not pay twice.
