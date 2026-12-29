# Ticket-Tock: handoff (2026-12-29, about 23:20 PKT)

## Redesign continuation

- Reviewed admin/support, account/auth/notifications/legal, and purchases/sales in separate file areas. Refined decision confirmations, refund action placement, ticket summary accessibility, and account navigation. Added the selected venue time zone to the seller date field.
- Checked the market calendar in the existing local preview. Selecting a day updated the URL and filtered the results. The preview did not provide authenticated admin or seller sessions for end-to-end action checks.
- TypeScript passed, ESLint reported 0 errors and 50 warnings, and all 301 tests passed. A subsequent Webpack production build passed compilation, TypeScript and static generation. The default Turbopack build stayed at compilation without diagnostics and was stopped before retrying. Real camera/payment flows remain untested. No commit was made.
- Additional preview checks covered the event receipt, legal navigation, market controls in en/es-MX/pt-BR, and narrow/tablet calendar layouts. Added the event time zone beside its date, 44px picker shortcuts, picker expanded state, and reduced-motion support for the calendar dialog. Authenticated admin and seller action checks remain pending.
- Finished the referral dashboard frame and loading state, sharing controls, earnings display and payout section using the shared theme. Financial terms and API requests remain intact. The final Webpack build passed after these edits, targeted lint passed, and 44 discovery/referral tests passed.
- An initial concern about admin role checks was traced through `auth.ts` and `requireMobileUser`: both refresh the role from the database and check account status and session version. No additional API changes were made for this concern.

For the next agent. The interrupted task is a **site-wide UI redesign** (session "End-to-end project testing"). This file says where it stopped, what else was done today, and what to do next.

## 1. Read first

1. `AGENTS.md`: Next.js 16 differs from what you know. Read `node_modules/next/dist/docs/` before writing code.
2. `plan.md`: the long-running tracker (product decisions, dated checkpoints).
3. `action-items.md`: the client's ordered task list and rules.
4. `design-system.md`: especially "Page pattern" and "Dates".
5. `.claude/handoff/BRIEF.md`: the rules the redesign agents worked under. They still apply.

**Rules that bind you**

- Security problems go to Omer first. Live changes to features, flows, payments or rules need Omer's written OK.
- The redesign is **look and wording only**. Don't change API routes, queries, permissions, validation, field names, amounts, deadlines or what a button does. Never hide prices, fees, deadlines, legal text or "can't be undone" warnings.
- **Nothing from today is committed.** Never `git checkout`, `stash`, `restore` or `reset` this tree: it holds several sessions' uncommitted work.
- The old session is still open and last asked: "finish and review the remaining pages myself, without agents?" Don't let it and a new agent edit at the same time.

## 2. Repository state

- Folder `/Users/mac/Developer/work/ticket-tock`, branch `feature/resale-mvp` at `2e699d3`.
- About 225 modified files, 87 untracked entries and 1 deletion (`components/auth/AuthBrand.tsx`).
- Worktrees under `.claude/worktrees/` belong to earlier branches. Leave them.

**Checks run for this handoff, on the current tree**

| Check | Result |
|---|---|
| `npx tsc --noEmit --incremental false` | passes |
| `npx eslint . --ignore-pattern '.claude/**'` | 0 errors, 50 warnings |
| `TMPDIR=$(cd "$TMPDIR" && pwd -P) node --test scripts/test-*.mjs` | 301/301 pass |
| `next build` | **not run** since the redesign |
| Browser check | **not run** for this handoff |

Without the `TMPDIR=` prefix, `test-staging-safety` (9) and `test-tockmission` (2) fail on a Mac because the temp folder is a symlink.

## 3. The redesign

**Ask from the user:** themed calendar and date/time pickers everywhere; every page consistent, less content, one clear primary action.

**Done by the coordinator:** `components/ui/{Page,ActionTicket,Calendar,DateTimePicker,PickerDialog}`, the "Page pattern" rules, the sell page frame (`app/resale/sell`, approved by the user), board calendar, admin end-time picker, removal of the footer's "How a resale works" block. No native `date`/`time`/`datetime-local` inputs remain.

Then five agents took one area each. **Dashboard finished. The user stopped the other four.**

| Area | State (from agent notes and which files changed) | Still to do |
|---|---|---|
| Dashboard | Done: payouts, finance, check-in, guest list, `DashboardSkeleton` | States with no test data: payouts ready / in review / action required; money owed, pending early payout, settlement rows. Real camera scan, printing |
| Discovery | Mostly done: `/`, `/resale`, event page, checkout results, 404/error/loading | Finish the 360px / 1280px pass and check unused texts |
| Account | `/account`, sign-in/up/reset/verify, support pages rebuilt | `/notifications` and the legal pages (untouched). Visual check of auth and support |
| Orders | `/resale/other-app-tickets` rebuilt; sell form (`TicketmasterSellerForm`) edited | **Untouched:** `app/tickets`, `app/orders/[orderId]`, `components/refunds`, `components/tickets`, `TicketResaleControls`. Check the sell form edits |
| Admin | All `app/dashboard/admin/**` pages, the staff support queue and `components/admin/**` were edited; new `Queue.tsx` | **Least certain.** Never reviewed line by line or confirmed in a browser. Includes the end-time picker |

Agent notes (partly stale, they were stopped mid-work): `.claude/handoff/status/`.

**Admin safety check so far (text comparison only, not a review):** fetch URLs, methods, request bodies, field names, checkboxes, `disabled` conditions and `minLength` match the pre-redesign copy. Differences: evidence links in `resale-claims` and `resale-verification` are now built differently; `ExternalTransferReviewActions` lost the words "(required)" from its note field, but Approve still needs the checkbox and a note. Confirm these by clicking through before anyone relies on these screens: they control refunds and payouts.

### Next steps, in order

1. Review the admin decision screens in the browser against the pre-redesign copy.
2. Finish Orders: `/tickets` (1461 lines, mixes old event tickets with resale), order page, refund form, sell form check.
3. `/notifications` and the legal page frame (never change legal text).
4. Visual pass at 360px, 768px and desktop, in es-MX, en and pt-BR, with no sideways scroll.
5. Run the checks in section 2, plus `npm run build`.
6. Ask the user before committing.

### Facts that save time

- While `NEXT_PUBLIC_PRIMARY_TICKETING_ENABLED` is off, `/dashboard` only redirects: admin → `/dashboard/admin/tocktrade`, rep → `/dashboard/support`, everyone else → `/resale/other-app-tickets`. Those are the real home pages; no "Back to dashboard" link on them.
- Switched-off product (`/events`, `/para-productores`, `/dashboard/events|venues|team`, `/team`): don't redesign.
- Chip tones on orders: amber = your turn or under review, red = problem, lime = good or paid, neutral = waiting on someone else.
- `.tt-card` is unlayered CSS with `position: relative`, so `sticky`/`absolute` on the same element does nothing. Use a wrapper.
- Translations: change en, es-MX and pt-BR together. `node .claude/handoff/msg.mjs get|apply|unused` does it safely. `messages/ui/*` match across locales; the base `es-MX.json`/`pt-BR.json` differ from `en.json` in some `CreateEventForm` and legal keys (not investigated).
- Open question, not changed: after a door scan, "Scan another ticket" only clears the result, so staff tap "Start camera" again.

### Undo an area

`.claude/handoff/before-redesign.tgz` is the tree as it was before the redesign (app, components, lib, messages, scripts). Extract into an empty folder and copy back **only** the files you mean to undo. It predates today's later edits by other sessions, so compare first. `.claude/` is excluded from git.

## 4. Other work done today (all uncommitted unless noted)

| Work | State | Detail |
|---|---|---|
| Ticketmaster-only resale MVP, Mexico/MXN only, Chile removed, Stripe Connect only, mobile handover | **Committed** | `plan.md`, `sheryar.md` |
| Seller paid notice, admin proof review, optional buyer confirmation | Local; needs Omer's OK | `plan.md`, "Codex implementation checkpoint" |
| Night Board theme, market discovery, public event pages | Local | `plan.md`, `design-system.md` |
| Stuck payouts fixed; full sale run in sandbox | Local | `plan.md` |
| Security review | Report only, **nothing fixed** | `security-review.md` |
| In-app notifications for every role | Local; needs the new cron deployed | `plan.md`, `lib/notifications/` |
| Four bugs: email language, stuck sales, failed refunds, balance repayment | Local; "Pay seller" change needs Omer's OK; not tried on real Stripe | `plan.md` |
| Motion components and UI polish; visible brand renamed to **Ticket-Tock** | Local; legal company name "TICKETTOCK TECHNOLOGIES LLC" kept on purpose | `components/motion/` |
| Resale sellers no longer asked Stripe for website / business category | Local, sandbox-tested; promoter and referral onboarding unchanged | `lib/commerce/resaleSellerConnect.ts` |
| Purchase stuck on "payment is confirming" | Resolved: the local Stripe forwarder had hung | section 5 |

If you change a mobile endpoint, update `sheryar.md`.

## 5. Local environment (as of writing)

- Dev server: `npm run dev` on port 3000 (Next 16.3.1). Public **ngrok** tunnel to it is running; sign-in links use the ngrok address, so test through that. Close it when not testing: the security review lists an urgent Next.js update.
- Database: `tickettock_dev` on MongoDB Atlas. Stripe test mode. `EMAIL_DEV_INBOX` redirects all email to one inbox. Seed scripts: `npm run seed:dev`, `npm run seed:resale`.
- Stripe webhooks arrive only while the forwarder runs. It defaults to port 3001, so start it with:

```bash
STRIPE_FORWARD_URL=http://localhost:3000 npm run stripe:forward
```

- Two forwarder processes are alive: PID 3442 (new, working) and PID 55727 (old, hung).
- Restart the dev server after any model change.

## 6. Open items waiting on a person

- Omer's written OK: new delivery/confirmation flow, "Pay seller" behaviour, and the security fixes that change behaviour (blocking account deletion mid-sale, limiting unpaid reservations).
- Send Omer the security review; update packages; fix the Google/Apple account joining.
- Resend: no verified sending domain yet.
- Stripe: a real Mexican Connect account, so a seller payout can be tested.
- Seller payout setup and state now have mobile endpoints, implemented locally. See docs/MOBILE_API_AUDIT.md. Device and real Mexican Stripe verification remain outstanding.
- Offered, not answered: make the Stripe forwarder time out and default to port 3000.
- Noticed, not investigated: two refund webhooks from the previous day failed with `external_refund_mismatch`.


## Mobile API coverage checkpoint, 29 December 2026

User requested complete mobile business-flow API coverage and a developer handoff. Added resale seller Connect status/onboarding with app callbacks, single listing details with owner visibility, buyer-only unpaid payment status, mobile checkout success/cancel returns carrying orderId, paginated market discovery and grouped event offers, admin resale listing/order queues, Bearer authorization on shared resale admin evidence/decision handlers, and Bearer account export/sign-out-everywhere. Account exports now include external resale records. Shared CORS includes DELETE.

Existing business services and conditional review/payout rules are reused. New implementation is local and uncommitted. Do not deploy solely on source coverage. The sandbox refused dev-server socket binding on both 0.0.0.0 and 127.0.0.1, so real HTTP/device/Stripe acceptance is outstanding. Read docs/MOBILE_API_AUDIT.md and sheryar.md, and regenerate the full inventory, source contracts and Postman collection with node scripts/audit-api-contracts.mjs. New route tests are scripts/test-mobile-resale-api.mjs.

Verification for the mobile checkpoint completed with 312/312 tests, passing TypeScript and a successful webpack production build. Full-repository lint had zero errors and 48 warnings. Default Turbopack build stalled and was interrupted. App/device and live Mexican seller payout acceptance remain unverified.
