# TicketTock — Ticketmaster-only resale MVP

Status: core resale MVP implemented locally; launch integrations and staging validation pending (2026-12-28). This is the living tracker and canonical handoff. Update it whenever a workstream changes, before switching tasks, and before ending a session. Mark implemented separately from verified; record files, commands/results, blockers and the next safe action.

## Product decisions
- TicketTock becomes a last-minute peer-to-peer resale marketplace; no new primary ticket sales, event creation, promoter/team onboarding, TockMission or new TockCredit.
- Preserve old records, existing purchases, refunds, settlements and support operations. Do not delete legacy modules.
- Ticketmaster only, official account-to-account transfer only. No Ticketmaster API, automation, account credentials or rotating QR screenshots. Seller transfers to the buyer's verified email; buyer accepts on Ticketmaster.
- Admin manually reviews screenshots and original acquisition evidence, event details and transfer eligibility. No claim of issuer-verified authenticity. Evidence must remain private.
- Only approved listings can be discovered, reserved and purchased. Seller cannot buy their own listing; fingerprint and atomic reservation prevent duplicates/double sales within TicketTock.
- Current fees: buyer +11%, seller -5%; no price above original acquisition price.
- Payment collected by Stripe; release seller amount only after verified/accepted delivery, event ends + 72 hours and no refund/dispute/review hold. Refunds to original payment method. Separate financial states: paid, transfer sent, delivered, eligible, paid out, refunded/disputed.
- Launch market not yet confirmed. Existing external resale is CLP/Chile and manual bank payouts; Stripe Connect availability for seller countries must be established before automated payouts. Never activate live financial flows merely to preview UI.

## Flow
```mermaid
flowchart TD
  S[Seller signs up and sets payout details] --> L[Create Ticketmaster listing and upload evidence]
  L --> R{Admin reviews}
  R -->|Reject| F[Reject or resubmit corrected evidence]
  R -->|Approve| M[Marketplace]
  M --> B[Buyer reserves and pays]
  B --> H[Hold seller funds]
  H --> T[Seller sends official Ticketmaster transfer]
  T --> A{Buyer accepts?}
  A -->|No / deadline| Q[Refund or admin review]
  A -->|Yes| E[Match evidence and wait until event ends]
  E --> P[72-hour protection period]
  P --> D{Unresolved dispute or hold?}
  D -->|Yes| Q
  D -->|No| X[Eligible for payout]
```

## Workstreams and acceptance criteria
- [x] **A — Product surface:** resale homepage, navigation, seller CTA, customer-only signup, hide legacy links. Preserve access to old ticket receipts and administrative operations.
- [x] **B — Access gates:** reversible primary-ticketing flag, legacy checkout/event-create API disabled in resale-only mode, mobile capability response, read-only preview when transaction switches are disabled; production retains explicit resale enablement.
- [x] **C — Verification:** private evidence, pending review, review queue, approve/reject, event-end validation, authorized admin routes, deny unreviewed/legacy listings in feed and checkout.
- [x] **D — Seller web:** browser listing form, payout readiness, own listings and statuses, ability to withdraw unsold listing. Existing Chile payout form is manual, not Connect.
- [x] **E — Transaction policy (implemented, integration verification pending):** release based on event end + 72h for new approved MVP orders, keep legacy rules and existing paid orders; confirm buyer identity and transfer, handle no delivery and disputes.
- [ ] **F — Verification (unit/type checks passed; staging/browser blocked):** type check, targeted unit tests and local route checks where safe; never use live payments or production DB writes.

## Follow-up blockers / launch gates
- Determine first market and Stripe-approved payout product. Existing external CLP payout is manual; US Stripe Connect requires country/currency support. Identity/payout readiness and real sandbox payment/transfer verification are mandatory before launch.
- Check Ticketmaster and local third-party resale restrictions; do not accept non-transferable, mandatory exchange-only, or unlawful event tickets.
- Manual review cannot prove issuer authenticity or prevent cancellation. Define buyer claim evidence and post-payout chargeback handling.
- Run an approved staging end-to-end transaction with test accounts before production. No real money or real tickets during development.
- Existing mobile client is not in this repository; update its navigation based on API feature flags before public mobile rollout.

## Change log
- 2026-12-28: reviewed existing TockTrade, payment, payout and claim workflows; agreed manual Ticketmaster-only MVP. Parallel workstreams started.

- 2026-12-28: marketplace, navigation, signup, locale copy, seller web flow, private evidence and admin review implemented; primary APIs hidden/gated. Full TypeScript passed at integration checkpoint. Manual Chile payout is temporary. Preview detects disabled transaction flags; no local environment secrets changed.
- 2026-12-28: order end snapshots, 72-hour payout eligibility and two-party transfer evidence integrated; atomic listing reservation and order creation, late-payment refund protection, Stripe refund/dispute reconciliation and payout holds implemented. Final scoped regression and TypeScript checks passed; database/Stripe sandbox integration remains pending.

## Handoff for the next session / agent (read first)

**Current product mode:** `NEXT_PUBLIC_PRIMARY_TICKETING_ENABLED=false` (default). Set true only to deliberately restore legacy product routes. Existing `NEXT_PUBLIC_RESALE_ENABLED` and `NEXT_PUBLIC_EXTERNAL_RESALE_ENABLED` remain separate launch gates. Both are enabled automatically on a correctly configured staging deployment; disabled markets render a safe, read-only web preview. Do not flip flags on an unknown DB. Local key is test-mode but DB name is not staging-named; do not mutate that DB or send real emails.

| Area | Entry points / contract |
|---|---|
| Public experience | `app/page.tsx`, `app/resale/page.tsx`, `components/resale/ResaleMarketplace.tsx`, Navbar/Footer/auth pages; localized core UX in `messages/{en,es-CL,pt-BR}.json` |
| Product gates | `lib/features.ts`, `next.config.ts`, `proxy.ts`, `lib/resaleOnlyRoutes.ts`, web/mobile auth signup and mobile feature API |
| Seller workflow | `/resale/sell` -> `components/resale/TicketmasterSellerForm.tsx`; `GET/POST /api/mobile/resale/external-listings` accepts active web cookie or mobile bearer, verifies email, CL bank details, ownership and transfer eligibility. Form submits screenshot + proof, fixed price and acquisition price. |
| Manual review | `/dashboard/admin/resale-verification`; `POST /api/admin/external-resale-listings/[listingId]/review`; admin provides verified end, reviews evidence and approves or rejects. Evidence stored privately, admin-only image response, capped at 1 MiB per JPG/PNG/WebP. |
| Listing state | `models/ExternalResaleListing.ts`: pending_review -> active or rejected; active -> reserved -> sold; pending/active sellers can withdraw. `verification.status=approved` required for feed and checkout. Legacy active external listings remain hidden (withdraw/resubmit; no automatic approval). |
| Checkout | `lib/commerce/externalResale.ts`, listing checkout endpoint. Requires approved Ticketmaster transfer, verified buyer email, confirmed event start and verified end; order stores the end. Reservation and order creation use a Mongo transaction with reservedOrderId. Late MVP payments are refunded rather than delivered to a competing buyer. |
| Delivery | `/resale/other-app-tickets`, `OtherAppOrderActions`, `POST /api/mobile/resale/external-orders/[orderId]/actions`: mark_sent / confirm_received for new orders require redacted image evidence; never share Ticketmaster credentials or barcode. Proof is private and admin-only at `/api/admin/external-resale-orders/[orderId]/evidence/[side]`. |
| Payment protection | `models/ExternalResaleOrder.ts`, `lib/commerce/resalePayoutPolicy.ts`, `externalOrderRules.ts`, `externalClaimWindows.ts`: new orders end + 72 hours, old orders start + 5 days. Manual bank payment marker checks buyer delivery, seller evidence and new payout date. |
| Operations | `/dashboard/admin/tocktrade`, `/dashboard/admin/resale-claims`, `/dashboard/admin/manual-payouts`. Manual claim review; no AI processing of new claim text. |

### Next work in priority order
1. Verify the implemented Stripe external-order refund/dispute webhook routing and payout freeze in a dedicated staging environment. Exercise Mongo transactions (requires replica set), atomic reservation, failed checkout, late payment/refund, webhook replay, dispute before/after payout, and external Stripe dashboard actions. Do not mark real payouts as paid. Post-payout clawback/recovery is not automatic.
2. Confirm launch country with the product owner; implement actual Stripe Connect seller onboarding and transfer/payout worker for a supported market. Current CLP seller payout needs manual bank transfer and is not Stripe Connect. Ensure payout-account identity, eligibility, currency and business approval before enabling sales.
3. Establish a safe staging DB with explicit marker/test key and test email allowlist (existing deployment guard). Seed fake seller/admin/buyer and synthetic proof. Run seller verification -> buy via Stripe test mode -> proof -> claim or release, including duplicate/race, rejected listing, missing proof and payout failure.
4. Test visual route smoke on a locally running Next dev server; verify primary paths and signup disabled. Do not use production database for this.
5. Add admin revocation/unpublish of approved unsold listings and a safe event-cancellation/reschedule process, including payout freezes and buyer refunds. Prohibit silent changes to verified event time. Resolve local legal and Ticketmaster resale eligibility.
6. Improve admin UX localization, evidence retention/encryption and storage lifecycle, seller identity verification, phone verification and mobile client migration. No issuer API or automated approval in MVP.

### Verification checkpoint
- Final `npx tsc --noEmit` exited 0 after transaction and webhook changes; rerun after subsequent changes.
- Focused ESLint: seller and verification modules pass; UI no errors (pre-existing warnings).
- Final focused regression: 64/64 passed, including 5 new payout/evidence/claim-window/route-boundary tests. Run `node --test scripts/test-other-app-protections.mjs scripts/test-resale-verification.mjs scripts/test-resale-fees.mjs scripts/test-resale-price-drops.mjs`. Staging-safety suite: 21/30 passed; 9 build-time config failures under Node v26.10.0. Reproduced the same 9 failures with the new feature flag removed from the transpiled test input (baseline), so they are not introduced by this flag. Investigate before release; do not bypass the guard.
- No database mutation, real Stripe transaction, Ticketmaster API call or deployment performed.
- Local server smoke blocked: port 3001 unreachable; dev on 127.0.0.1:3002 returned listen EPERM. No browser visual verification claimed. No Git metadata available in the current workspace; no commit or branch created.

### Transaction implementation checkpoint
- `app/api/mobile/resale/external-listings/[listingId]/checkout/route.ts`: approved listings only, verified buyer email, atomic reservation/order linkage and card checkout for new orders.
- `lib/commerce/externalResale.ts`: reserved listing identity, snapshot of approved event time, payment amount/currency validation, late payment refund rather than sale of an already released listing.
- `lib/commerce/reconcileExternalResaleStripe.ts`: external refund/dispute webhook reconciliation; dispute blocks payout and refunds, failed/pending refunds remain held, no automatic post-payout recovery. Admin sees financial states.
- `models/ExternalResaleListing.ts` and `models/ExternalResaleOrder.ts`: additive fields preserve existing records. Legacy orders continue under the previous policy; the new 72-hour rule uses the reviewed event-end snapshot.
- Payment collection is not a regulated escrow product. No buyer bank details should be gathered for ordinary card purchases; refunds go to the original payment method. Seller financial onboarding must use Stripe-hosted Connect where supported. No raw bank data should be added to the new implementation.
- Policy decisions not confirmed by the owner: fixed price (no markup over original price), buyer +11% / seller -5% existing fees, exact 72 hours (rather than 48), and preserving existing CLP/Chile manual payout as temporary development fallback. Confirm market and policy before launch.

### Agent resume protocol
1. Read this file first; inspect current project files rather than assuming prior code is absent.
2. Pick the highest-priority unverified workstream above. Write a dated checkpoint before cross-cutting changes; keep parallel owners' file scopes disjoint.
3. Record changed paths, interfaces, migrations/indexes, tests run and exact failure messages; distinguish implemented, tested, and deployed.
4. Never enable payments, change secrets, or write to an unspecified database just to verify an implementation. Keep old order/refund paths available.
5. Update this file on interruption or handoff, including the next concrete action and any pending decisions.

### Admin take-down of unsold listings: Claude Code (2026-12-28), DONE locally, not deployed
- **Branch / commit:** `feature/resale-verification`, `1326e45`, merged into `feature/resale-mvp`. Covers the unpublish part of "Next work" item 5 only.
- **Changes:** admins take a listing down from `/dashboard/admin/tocktrade` with a required reason. The seller sees the reason on `/resale/sell`.
- **Files:** new `lib/commerce/externalListingRemoval.ts`, `app/api/admin/external-resale-listings/[listingId]/unpublish/route.ts`, `components/admin/ExternalResaleUnpublishAction.tsx`, `scripts/test-resale-unpublish.mjs`; edited `models/ExternalResaleListing.ts` (additive `removal` field, no migration or index), `app/dashboard/admin/tocktrade/page.tsx`, `app/resale/sell/page.tsx`, `components/resale/TicketmasterSellerForm.tsx`, `messages/*.json`.
- **Decisions:** a listing reserved by an order with `eventEndsAt` can be taken down; if that buyer still pays, the existing late-payment path refunds them. Older-policy checkouts and sold listings are refused (409). The route works with resale switched off, like seller withdrawal. The open Stripe checkout is not expired, so a buyer can be charged and then refunded.
- **Tests:** `tsc` exit 0; ESLint clean on changed files; all `scripts/test-*.mjs` 231/231 (with `TMPDIR=/private/tmp`). On a local dev server with a throwaway replica-set database: signed-out and seller 403, missing reason 422, on-sale and reserved removed, older-policy checkout / sold / repeat 409, listing gone from the feed, seller sees the reason. Late payment after take-down run twice with a stubbed Stripe: one refund, listing stays removed.
- **Not tested:** clicking through the form in a browser; a real Stripe test-mode refund; the signed webhook end to end.
- **Known issues:** a removed ticket can be resubmitted (it needs approval again, and the reviewer is not shown the earlier take-down). `GET /api/mobile/resale/external-listings?mine` omits removed listings, so mobile sellers see them disappear without a reason. The admin table shows the newest 200 listings only.
- **Next action:** show earlier take-downs and rejections in the review queue, then event cancellation/reschedule with payout freezes and refunds (rest of item 5). Items 1-3 still need a staging environment and a launch-country decision.

### Git setup (2026-12-28)
- `main`: the original code exactly as in `Web-main.zip` (upstream commit `1d637be93124b94c1341869e967c7920110109e7`). Do not commit new work to it.
- `feature/resale-mvp`: integration branch, checked out in the project folder. The first two commits hold everything done before the repository existed.
- Use a separate worktree per task, e.g. `git worktree add -b feature/<name> .claude/worktrees/<name> feature/resale-mvp`. Next.js needs `node_modules` inside the worktree (`cp -Rc`).
- Local only: no remote, nothing pushed.
- Staging-safety suite: 30/30 with `TMPDIR=/private/tmp`; the 9 failures noted above did not occur.

### Claude Code (2026-12-28), DONE: original 23 launch countries + full test run
- **Owner decision (2026-12-28):** launch in the original countries: CL, US, GB and the 20 euro countries in `SUPPORTED_PAYOUT_COUNTRIES`. This replaces every earlier "Chile only" note in this file.
- **Branch:** `feature/resale-stripe-connect`, merged into `feature/resale-mvp`.
- **Changes implemented**
  - Listings use the event country's currency and the venue's time zone (`lib/commerce/resaleMarkets.ts`; new optional `event.timeZone`, older listings stay on Chile time). API prices are minor units (CLP unchanged).
  - A seller can only list in a currency they can be paid in. Chile: bank details, paid by hand. Elsewhere: Stripe-hosted Connect onboarding (`/api/resale/connect/*`, `resaleSellerConnect.ts`), reusing the one `PromoterAccount` per user.
  - Automatic Stripe payout job (`payExternalResaleSellers.ts`, new order status `payout_processing`), run by the external-resale cron. **Off unless `RESALE_AUTO_PAYOUTS_ENABLED=true`**; until then non-CLP sales stay held in `payout_due`, and the admin page says so. The manual payout queue is CLP only.
  - Football is refused for GB as well as CL.
  - Bug fixed: the payment webhook failed (500) when Stripe's balance transaction was not ready yet; it hit 2 of 4 test payments. Resale orders are now recorded without waiting for it.
  - Dev tools: `npm run seed:resale` (fake accounts and listings through the real routes), `npm run resale:skip-wait` (skips the 72h wait).
- **Tests performed:** 244/244 automated, type check, lint, production build. Live run on a throwaway replica-set database with real Stripe TEST checkout: listings in CL, US, GB, ES, DE; admin approve and reject; two buyers at once; proof required on both sides; claim refunded; claim decided for the seller; missed transfer refunded by the job; 72h hold; Chile paid by hand once. Form, review and marketplace also clicked through in a browser.
- **Not proven / blockers**
  - Stripe Connect is not enabled on the test Stripe account, so real onboarding and a real transfer have not run. The payout job was tested with a stand-in for Stripe (including two runs at once: one transfer each).
  - Before switching payouts on: confirm the platform account can hold EUR and GBP balances (transfers need balance in the same currency) and that cross-border payouts to these countries are allowed for its country.
  - A card dispute after the seller is paid is shown to admins but the transfer is not reversed.
  - Resale laws differ by country (price caps, licences, event bans). Only the football bans are coded; needs legal review per country.
- **Next recommended action:** enable Connect on the test Stripe account, run one real seller onboarding and transfer, then decide on `RESALE_AUTO_PAYOUTS_ENABLED`.

### Claude Code (2026-12-29), DONE: Stripe Connect only
- **Owner decision (2026-12-29):** no bank-transfer payouts. Every resale seller is paid through Stripe Connect; real Stripe keys come later. Replaces every earlier note about Chile being paid by hand.
- **Branch:** `feature/resale-stripe-connect`, merged into `feature/resale-mvp`.
- **Consequence: Chile is closed for resale.** A US Stripe platform can't pay Chilean accounts (Chile is not on Stripe's cross-border payout list, docs.stripe.com/connect/cross-border-payouts). 22 countries stay open. To reopen Chile once a Stripe account can pay there, empty `NOT_PAYABLE_BY_CONNECT` in `lib/commerce/resaleMarkets.ts` and drop the CLP conditions on `MANUAL_RESALE_CURRENCY`.
- **Changes implemented:** removed the resale bank-details form, `/api/resale/seller-bank-details`, `/api/mobile/resale/seller-bank-details` and `resaleSellerPayouts.ts`; `sellerCanBePaidIn` now lives in `resaleSellerConnect.ts`; CLP listings are hidden from the marketplace and can't be bought; bank-payout links hidden in resale-only mode. API: `seller_bank_details_required` no longer exists, sellers get `seller_payout_account_required`.
- **Kept on purpose:** old CLP orders, `ResaleSellerBankAccount` data and `/dashboard/admin/manual-payouts` (reachable by address only), so past sales can still be settled. Promoter and TockMission bank payouts are untouched.
- **Tests performed:** 244/244 automated, type check, lint, production build. Live on a throwaway database with real Stripe TEST checkout: refusals (Chile, bank endpoints, football, wrong currency), US sale to payout, UK claim refunded, hand payment refused, payout step with a stand-in for Stripe (two runs at once: one transfer).
- **Known issues:** Connect still not enabled on the test Stripe account, so real onboarding and transfer are unproven. `RESALE_AUTO_PAYOUTS_ENABLED` stays off. The header's city picker (`lib/location/cities.ts`) only lists Latin American cities and defaults to Santiago; it needs US/UK/EU cities, in step with the mobile app. The mobile app must drop its bank-details step.
- **Next recommended action:** enable Connect in the Stripe test dashboard, then run one real seller onboarding and transfer.

### Claude Code (2026-12-29), DONE: Mexico is the target market
- **Owner decision (2026-12-29):** the target market is Mexico; leave Chile out everywhere. Replaces the earlier 23- and 22-country notes.
- **Branch:** `feature/resale-stripe-connect`, merged into `feature/resale-mvp`.
- **Mexico is the only open country.** Stripe Connect pays Mexican sellers only from a Mexican Stripe account, and that account can't pay sellers in the US, UK or EU (docs.stripe.com/connect/cross-border-payouts). Open countries live in one list, `OPEN_RESALE_MARKETS` in `lib/commerce/resaleRules.ts`; check Stripe can pay a country before adding it.
- **Changes implemented:** MXN prices in centavos, minimum MXN 20, Mexican time zones; marketplace and checkout only accept open countries; Mexican city picker with Mexico City as default; venue search and default times use Mexico; Spanish pages write `MXN 1,234.50` (`resaleFormat.ts`); Chile removed from resale pages. Bug fixed: the admin claims page showed every amount as CLP.
- **Kept on purpose:** the `es-CL` language code (shared with the mobile app and stored data), old CLP records, and Chile code in the switched-off promoter and TockMission features.
- **Tests performed:** 244/244 automated, type check, lint, production build. Live on a throwaway database with real Stripe TEST checkout in MXN: refusals, review, two buyers at once, two sales, claim refunded once in full, 72h hold, payout step with a stand-in for Stripe (two runs at once: one transfer).
- **Known issues / blockers:** real seller onboarding and transfers need a Mexican Stripe account with Connect; the current test account is US with Connect off. Football tickets are still refused in the seller form for every country. Spanish copy says "entrada"; Mexico says "boleto". Mexican resale rules and platform tax withholding need a local lawyer and accountant. The mobile app needs the same city list, MXN and no bank-details step.
- **Next recommended action:** create the Mexican Stripe test account, enable Connect, run one real onboarding and transfer.

### Claude Code (2026-12-29), DONE: Chile removed everywhere
- **Owner decision (2026-12-29):** Chile is not supported at all, in any part of the product, so everything is consistent. Replaces every earlier "kept on purpose" note about Chile.
- **Branch:** `feature/resale-stripe-connect`, merged into `feature/resale-mvp`.
- **Changes implemented:**
  - The Spanish site is now Mexican Spanish: language code `es-MX` (`messages/es-MX.json`). The old `es-CL` still works when it arrives from a saved cookie, an old record or the mobile app (`currentLocale` in `i18n/config.ts`, `localeSchema` in `lib/validation/locale.ts`).
  - Bank-transfer payouts are gone everywhere (forms, endpoints, admin page, "mark as paid", email). All payouts go through Stripe; `payoutStartFilter` only pays currencies of open markets.
  - Mexico is a Stripe Connect payout country and the default country, currency and time zone. Chile can't be chosen for payouts by any setting.
  - The Chilean football rule and its question to promoters are gone; the "Under CLP 30,000" filter is "Under MXN 500" (`under500`; the app's old `under30000` is still accepted).
  - Removed settings: `MANUAL_PAYOUT_COUNTRIES`, `NEXT_PUBLIC_TOCKMISSION_CHILE_WITHDRAWALS_ENABLED`.
- **Architectural decision (old records):** `CLP`, `manual_bank` and `awaiting_manual` stay as readable values, and listings without a time zone keep the one they were made in, so old orders still show correctly. An old bank-transfer settlement is refused, never sent to Stripe.
- **Tests performed:** automated tests, type check, lint, production build; live check of the main pages in 3 languages, old cookie, mobile feed with old and new language codes, removed endpoints answer 404.
- **Known issues / blockers:** the Chilean-law sentences were removed from the Terms and refund policy at the owner's request (2026-12-29); the general consumer-rights wording stays. A lawyer still has to write the Mexican terms. If the live site has unpaid Chile bank payouts, settle them before deploying: this version has no screen for it. Spanish copy still says "entrada", not "boleto".
- **Next recommended action:** create the Mexican Stripe account, enable Connect, run one real onboarding and transfer.

### Claude Code (2026-12-29), DONE: mobile handover file
- **Branch:** `feature/resale-stripe-connect`, merged into `feature/resale-mvp`.
- **Changes implemented:** `sheryar.md`, a handover for the mobile developer and their AI agent: what changed, app checklist, endpoints, errors, statuses, known gaps. No code changed. **Whoever changes a mobile endpoint updates this file too.**
- **Tests performed:** public and signed-in reads, the switched-off endpoints and the file's own example listing (created, then withdrawn) were called through the shared test link. Checkout and order actions were described from the code, not called again.
- **Known issues / blockers:** the app can't start seller payout setup: `/api/resale/connect/onboarding` only accepts the website's sign-in (401 with an app token). There is also no app endpoint to read whether the account is ready.
- **Next recommended action:** add a mobile endpoint to start seller payout setup and read its state, returning to the app afterwards.

### Client action items (2026-12-29): read before choosing work
- `action-items.md` holds the client's ordered task list and rules, word for word, followed by our status for each item. Work in that order. Update the status table when an item changes.
- Its rules apply to every agent: security problems go to Omer first, and any live change to features, flows, payments or rules needs Omer's written OK.
- Superboletos and WonDamus are on the list, but later: Ticketmaster only stays in force until section 9.

### Codex resume checkpoint (2026-12-29)
- Reviewed the integrated branch `feature/resale-mvp` at `2e699d3`, including Claude's merged verification, Mexico-only, Connect-only and mobile handover work. Working tree was clean on arrival; no remote configured.
- Treat `action-items.md` and the latest dated decisions above as authoritative over earlier launch-country, locale and payout notes. Mexico/MXN, Ticketmaster-only, manual review, official transfers and Stripe Connect-only are the active design.
- Fresh local checks: `TMPDIR=/private/tmp node --test scripts/test-*.mjs` passed 234/234. Raw `tsc --noEmit --incremental false` initially referenced deleted routes from stale `.next/types`; `npm run typecheck` regenerated route types and passed. No database writes, Stripe calls, email sends or deployment performed.
- Next development priority per client action list: section 1 security/flow risk review and report to Omer; real Mexican Stripe account/resale approval and real Ticketmaster transfer are external dependencies. Known gaps to review include mandatory order-proof matching/approval before payout, manual order freezes, admin MFA, full authorization/file audit and mobile payout onboarding. Do not activate live flows or move ahead of client approvals.
- No feature changes made during this catch-up; this is a fresh verification and handoff checkpoint, not a completed security audit.

### Proposed transfer confirmation policy (2026-12-29; pending approval)
- Owner request: do not make a TicketTock buyer confirmation a permanent payout dependency. Notify the buyer by email after admin approves seller transfer evidence; if the buyer does not respond, keep the order pending through the event and release only if all payout conditions are satisfied and no dispute is open.
- Important distinction: Ticketmaster Mexico distinguishes a sent/pending transfer (which can still be cancelled) from an accepted/completed transfer (which the seller cannot cancel). See https://help.ticketmaster.com.mx/hc/es-mx/articles/52337276376337 and https://help.ticketmaster.com.mx/hc/es-mx/articles/52257743289873. Silence is not proof of acceptance. For the proposed no-response path, require manually approved seller-side evidence of completed/accepted transfer matched to buyer, event/date, seat and quantity. A sent-only screenshot may trigger an invitation reminder, but cannot unlock payout. Unclear, cancelled or pending-only transfers remain held for review.
- Proposed flow: paid -> awaiting transfer -> seller proof submitted -> manual review -> approved completed transfer -> buyer notified (confirm or dispute) -> waiting for event/protection deadline -> payout eligible if no hold/refund/dispute; a buyer confirmation is optional for this path. Reject incorrect proof and allow resubmission; log review, notification status, confirmation and all order transitions. Failed/bounced notifications require review, not a silence-based release.
- Keep the existing event end + 72-hour protection by default; confirm whether the owner intends to shorten it. Buyer can report nonreceipt/invalid/wrong ticket and other delivery issues up to the disclosed cutoff, even without clicking confirm. Silence never sets buyerConfirmedAt or claims the buyer actually acknowledged receipt. New orders only; existing paid orders retain their agreed policy unless explicitly approved.
- Implementation not started: current `externalOrderRules.ts` requires buyer confirmation or seller-resolved claim and opens review after 24h of silence; `external-orders/[orderId]/actions` currently emails on mark_sent, not admin approval. Replace the silence review only for approved completed transfers, introduce explicit proof-review and notification audit fields, extend claim windows, enforce the policy in both payout eligibility and transfer worker, test proof/payout/dispute races and notification failures, update `sheryar.md` and `action-items.md` on implementation. No live change without Omer's written approval; auto payouts remain off.
- Additional owner requirement: after Stripe confirms successful payment and the reservation-to-sale transaction commits, notify the seller immediately (email and an in-app order action; push optional where available). Include event/ticket, buyer's verified Ticketmaster transfer email, transfer deadline, order link and instructions to transfer manually on Ticketmaster and submit proof. Use a durable, retryable, idempotent notification job keyed by order ID; do not notify for unpaid, late/refunding or duplicate webhook orders. Remind the seller before the transfer deadline; retain the existing missed-transfer refund policy. Current `fulfillExternalResaleOrder` sets `awaiting_transfer` but has no dedicated external-sale seller notification. This remains proposed work; no email sent or code changed.

### Codex implementation checkpoint (2026-12-29) — seller notice / reviewed delivery / optional buyer response
- Implemented in the current integration branch working tree, not deployed. New orders use `transferReviewRequired`; historical paid orders continue under their old contract. No payout switch or secrets changed.
- Seller paid notice only after the committed successful Stripe sale, with verified recipient email, venue-local deadline, order link, manual transfer instructions; deadline reminder and best-effort push. Order-backed retry leases, provider idempotency keys, cron retries. Buyer approval notice only after manual accepted/completed proof approval; event and final reminders.
- Admin queue: `/dashboard/admin/resale-claims`; private evidence links, match attestation, required note, approve/reject/sent-only and seller resubmission. Review bound to exact evidence timestamp; reviewer/time/note history retained. Older evidence contents are overwritten on resubmission; a full immutable evidence archive/audit trail is still pending.
- Payout gates: `externalOrderRules.ts`, `externalClaimWindows.ts`, `externalOrderNotices.ts`; new orders require approved completed proof, seller evidence and confirmed Resend delivery before eligibility and Stripe payout. Silence does not write buyerConfirmedAt. Buyer can dispute through protection deadline, which defaults to verified event end + 72h and extends to at least 24h after confirmed notification if late. Terminal undelivered email or overdue unapproved proof escalates to manual review after deadline, not payout.
- Resend send acceptance is distinct from actual delivery: cron polls the email ID with the existing SDK; read permission is a launch dependency. Successful delivery to mailbox is not proof buyer read the email. Real delivery, bounce, push, and Stripe Connect remain untested. No actual ticket transfer or email sent.
- Web and mobile serialization updated; `sheryar.md` describes new fields. Existing admin claim decision and web order page now also validate session version (stale-session security gap found during this work; report to Omer).
- Verification: 242/242 automated tests (8 new checks including mocked notification/receipt worker), typecheck and scoped lint. Real route/browser/sandbox transaction verification pending. No remote configured, no git commit attempted (repository metadata read-only in this session).
- Next: obtain Omer's written approval for new flow and arrange dedicated test DB, test email allowlist/Resend delivery read access, and Mexican Connect sandbox; test the full checkout, seller email, proof approval, buyer email delivery, silence payout, dispute/failure, and no duplicate messages. Auto payout remains off. Do not deploy before this.

### Night Board theme · 2026-12-29

The approved green concert design is implemented locally on `feature/resale-mvp`. Start with `design-system.md` for the tokens, typography and interaction rules. The optimized crowd image is `public/backgrounds/night-board.webp`. The new fonts and licenses live in `assets/fonts`.

- The active resale homepage and `/resale` use the same schedule, with search in the header, a date rail and a ticket receipt dialog. The default view keeps the full inventory. Weekly and venue-local day filters are explicit. Only public fields, display prices and the own-listing flag go to the board.
- Updated the web shell, sign-in and account, buyer and seller flows, checkout outcomes, ticket and order history, support, legal, review queues and operations. Existing commercial rules and enablement flags stay in force. The separately gated primary-ticketing product retains its legacy event-specific layouts. The native app is outside this repository.
- Added `scripts/test-night-board.mjs` for dates, links and translated ticket rows. Use `node --test scripts/test-*.mjs`, `npm run lint` and `npm run build -- --webpack`. ESLint now excludes independent checkouts under `.claude/worktrees`.
- Server rendering covered sample inventories, navigation and order states. The environment blocked local port binding and browser startup. Verify actual mobile and desktop rendering, keyboard focus, the native calendar, animation frame pacing and sandbox checkout on an approved test environment. No deployment or live transactions were performed.

### Discovery and workflow audit · 2026-12-29

- Split the landing and buyer experiences through a shared market renderer. Added illustrated categories, MXN price ceilings, sorting and 12-result pagination. Categories are stored on external listing events. Existing records and older clients default to Other without a data migration.
- Added seller status and category filtering, searchable buyer/seller history with eight orders per page, and admin transaction and evidence queues. Existing authorization and payment checks remain in place.
- The web board filters before pagination within the existing 500-candidate query window. Seller controls cover the latest 50 listings. Admin views retain bounded queues. For larger inventory, move match, sort and totals into indexed database queries. The mobile feed retains its existing response cap.
- Verified production webpack build, 251 tests, 15 mock marketplace renders across three locales and lint with 51 warnings and no errors. Browser, real database and payment verification remain pending. No deployment.

### Public event pages · 2026-12-29

- Marketplace links now open /resale/events/[slug] with the selected offer in the query. The event page replaces the old ticket modal. Shared links omit the offer. Public pages group approved on-sale inventory by normalized event name, venue, city and exact start time. Spelling differences can split shows until canonical event IDs exist. Unavailable events return a custom 404.
- Guests can compare offers and see fees. The buy action carries the offer back through sign-in. Date confirmation remains mandatory. A missing offer cannot start checkout. Sellers can manage their listing and admins have an operations shortcut.
- Mock render tests cover guest, buyer, seller, admin and missing offers. Browser and live integration checks remain pending.

### Admin verification simplification · 2026-12-29

Pending tickets are grouped by show. A compact seat, seller and asking-price row opens one review at a time. Evidence links and separate approval or rejection steps use the existing admin API and permissions. The queue retains its first-100 limit.

### Claude checkpoint (2026-12-29): stuck payouts fixed, new flow run end to end
- **Changes implemented** (uncommitted, on top of the Codex work in this folder):
  - Local email mode (`EMAIL_DELIVERY_MODE=console`, never in production) prints order notices and counts them as delivered. Before, they failed and every sale stayed held.
  - Approved proof whose buyer email was never sent, or not confirmed a day after approval, now goes to admin review at the deadline. Before, only a bounce did.
  - "Pay seller" by an admin replaces an undelivered buyer email (`buyerNoticeWaivedAt`). It never replaces an approved proof.
  - A claim decided before the proof was approved comes back to review if the email then fails.
  - The admin claims page says whether proof and email are in order. Its summary no longer states the old 24-hour reason on new orders.
  - `npm run resale:skip-wait` works with the new flow.
- **Files modified:** `lib/email.ts`, `lib/commerce/externalOrderRules.ts`, `lib/commerce/externalResale.ts`, `lib/commerce/externalResaleClaimSummary.ts`, `models/ExternalResaleOrder.ts`, `app/api/admin/external-resale-claims/[orderId]/route.ts`, `app/dashboard/admin/resale-claims/page.tsx`, `app/dashboard/admin/tocktrade/page.tsx`, `scripts/resale-skip-wait-dev.mjs`, `scripts/test-other-app-protections.mjs`, `sheryar.md`.
- **Tests performed:** 256/256 automated tests, typecheck, lint on changed files. Three sandbox sales on the dev database: email delivered → `payout_due` with no buyer confirmation; email bounced → admin review → "Pay seller" → `payout_due`; local email mode → `payout_due`. Real Resend delivery and bounce status were read back. The 72-hour wait was skipped by changing the date.
- **Known issues / blockers:** the Resend account has no verified domain, so ordinary users can't be emailed yet. For localhost, `EMAIL_DEV_INBOX` in `.env.local` sends every email to the Resend account owner's inbox, with the intended recipient in the subject (`lib/resendClient.ts`; ignored in production). Tested with two password resets: delivered. Payouts to a seller are untested (no Mexican Connect account). A running dev server must be restarted after a model change. Test sales named "Email test ..." are left in the dev database.
- **Next recommended action:** verify a sending domain in Resend, set `EMAIL_FROM` to it, and get Omer's written OK for the new flow before it goes live.

### Claude checkpoint (2026-12-29): security review, DONE (review only)
- **Changes implemented:** none in the app. Findings are in `security-review.md`: eight problems (two urgent) and twelve small improvements.
- **Files modified:** `security-review.md` (new), `action-items.md` (row 1), this checkpoint.
- **Tests performed:** local access tests between the seeded accounts, 50 admin checks as a customer and signed out, forged Stripe messages, scheduled jobs without the secret. All refused. The push-notification test did reach a private address (finding 5).
- **Known issues / blockers:** the live site, its hosting settings and the mobile app were not reviewed. Blocking account deletion during a sale and limiting unpaid reservations change behavior, so they need Omer's written OK.
- **Next recommended action:** send the list to Omer, then update the packages and fix the Google/Apple account joining.

### Claude checkpoint (2026-12-29): in-app notifications for every role, DONE locally
- **Changes implemented** (uncommitted): a bell, live pop-ups and `/notifications` for buyers, sellers, promoters and staff. Things to do stay open until the record itself is done, whatever is clicked or read. In-app only: no new emails or push messages.
- **How it works:** after a change is saved, call `syncNotifications(kind, id)` (`lib/notifications/sync.ts`). It reads the record, applies the rules in `lib/notifications/subjects`, and writes only the difference. `/api/cron/notifications` (every 5 minutes, `CRON_SECRET`) repairs missed ones and sends deadline reminders. Texts: `messages/ui/notices{Resale,Platform}.*.json`. To add one: a type, a rule and its texts.
- **Tests performed:** `npm run test:notifications`; the whole suite passes except `test-night-board.mjs`, which failed before this work; typecheck, lint and production build. The full sale, proof, claim, refund and support flow ran over HTTP on a separate local database with a stand-in for Stripe, and in a browser as seller and admin.
- **Known issues / blockers:** a push message refreshing open tabs was not verified (the test browser refused the service worker). The email language bug found here is fixed in the next checkpoint.
- **Next recommended action:** deploy with the new cron job; it creates notifications for work that is already open.

### Claude checkpoint (2026-12-29): four bugs fixed, DONE locally
- **Changes implemented** (uncommitted):
  - **Email language:** a text asked for in a named language now comes in that language (`i18n/request.ts`). Password reset and verification emails also treated `es-MX` visitors as English; they now use `requestEmailLocale()` (`lib/email.ts`).
  - **Stuck sales:** "Pay seller" on a report made before the ticket was sent puts the sale back to waiting for the transfer, with a new deadline (24 hours, or 30 minutes before the event). Missed: the buyer is refunded. The buyer can report once more about the ticket that is then sent; the first report is kept in `earlierClaims`. Sales already stuck, or still without good proof a day after the decision, return to the admin queue once the protection deadline has passed.
  - **Failed refunds:** shown first on the refunds page with the reason and "Try refund again". A retry looks in Stripe for an accepted refund before sending a new one (`lib/commerce/approvedRefund.ts`, shared by website, app API and event cancellation). Late news about an old attempt is ignored.
  - **Balance repayment:** Stripe returns to `/dashboard/finance`, which says whether the payment was received or cancelled.
- **Tests performed:** `npm run test:refund-retry` (new), new cases in `test:other-app-protections`, the whole suite (all pass except `test-night-board.mjs`, as before), typecheck, lint, production build. 36 checks over HTTP on a separate local database with a stand-in for Stripe, plus the earlier 50 notification checks.
- **Known issues / blockers:** not tried against real Stripe. `test:staging-safety` and `test:tockmission` fail when the temp folder is a symlink, as on a Mac by default; run them with `TMPDIR=$(cd "$TMPDIR" && pwd -P)`.
- **Next recommended action:** get Omer's OK for the new "Pay seller" behavior before it goes live.

### Claude checkpoint (2026-12-29): UI redesign interrupted, handoff written
- **Read `HANDOFF.md` first:** state of the site-wide redesign (four of five areas unfinished), today's other work, next steps.
- **Changes implemented:** none in the app. **Files:** `HANDOFF.md`, this checkpoint; redesign notes and rollback copy in `.claude/handoff/`.
- **Tests performed:** typecheck passes, lint 0 errors, 301/301 tests. No build or browser check.
- **Next recommended action:** review the admin decision screens, then finish tickets, order and refund pages.

### Codex continuation (2026-12-29) — shared UI and final build

- Added the event time zone beside its date, 44px picker shortcuts, expanded-state accessibility, and reduced-motion support for the calendar dialog.
- Aligned the referral dashboard and loading state with the shared theme. Kept financial terms and payout API requests intact.
- Preview checks covered the market, event receipt, legal navigation, en/es-MX/pt-BR controls, and narrow/tablet calendar layouts.
- Final `next build --webpack` passed compilation, TypeScript and static generation. Targeted lint and 44 discovery/referral tests passed. The earlier full suite passed 301 tests.
- Default Turbopack compilation did not finish or report diagnostics during the attempt and was stopped before the successful Webpack retry.
- Authenticated admin/seller action checks and real camera/payment flows remain pending. No commit or deployment was made.


## Mobile API coverage checkpoint, 29 December 2026

User requested complete mobile business-flow API coverage and a developer handoff. Added resale seller Connect status/onboarding with app callbacks, single listing details with owner visibility, buyer-only unpaid payment status, mobile checkout success/cancel returns carrying orderId, paginated market discovery and grouped event offers, admin resale listing/order queues, Bearer authorization on shared resale admin evidence/decision handlers, and Bearer account export/sign-out-everywhere. Account exports now include external resale records. Shared CORS includes DELETE.

Existing business services and conditional review/payout rules are reused. New implementation is local and uncommitted. Do not deploy solely on source coverage. The sandbox refused dev-server socket binding on both 0.0.0.0 and 127.0.0.1, so real HTTP/device/Stripe acceptance is outstanding. Read docs/MOBILE_API_AUDIT.md and sheryar.md, and regenerate the full inventory, source contracts and Postman collection with node scripts/audit-api-contracts.mjs. New route tests are scripts/test-mobile-resale-api.mjs.

Mobile checkpoint validation completed with 312/312 tests, passing TypeScript and a successful production build using webpack. Full lint had zero errors and 48 warnings. Turbopack stalled before fallback. Live HTTP tests remain blocked by sandbox socket restrictions. No deployment or commit was made.
