# Ticket-Tock: team action items

This is all the work we've committed to on Ticket-Tock and WonDamus, in the order it should be done. Finish each section before starting the next, unless a task says otherwise.

## Rules for all work

- **Security problems come first.** If you find anything that could expose user data, accounts or money, tell Omer right away and start on the fix before other work.
- **Get approval before changing behavior.** Any live change to features, user flows, payments or rules needs Omer's written OK, including urgent fixes. Security patches and performance work that don't change behavior can go out without it.
- **Commit code to the client's repository as you go.** All accounts stay in the client's name.
- **Only use user data when the task needs it.**

## 1. Check the risks first

- [ ] Check whether the Stripe account can pay sellers in Mexico and allows ticket resale
- [ ] Review the current onboarding, buying and selling flows, and list what must change to support ticket checks
- [ ] Send Omer a list of any security problems that already exist
- [ ] Transfer a real Ticketmaster ticket between two of our accounts, and save every email and screen from both sides

## 2. Improve onboarding, buying and selling

- [ ] Simplify the sign-up steps
- [ ] Simplify the selling steps, with clear guidance for sending a transfer
- [ ] Simplify the buying steps, with clear guidance for accepting a transfer
- [ ] Build security into each part of the app and website as you update it

## 3. Build Ticketmaster ticket checks

The seller transfers the ticket to the buyer through Ticketmaster. Ticket-Tock holds the payment, checks proof of the transfer, and pays the seller after the event.

**Listing**

- [ ] Collect the event, venue, date, seat and quantity for each ticket
- [ ] Ask the seller for proof that the ticket can be transferred
- [ ] Block tickets that can't be transferred, and save as drafts those that open for transfer later
- [ ] Catch the same ticket being listed twice

**Payment and transfer**

- [ ] Hold the buyer's payment until after the event
- [ ] Show the seller where to send the ticket, and set a transfer deadline
- [ ] Collect proof from both sides: the seller's transfer confirmation and the buyer's confirmation that the ticket arrived
- [ ] Match the proof to the order: event, date, seat, quantity and buyer
- [ ] Track each order's status from paid to transferred to completed or refunded
- [ ] Freeze the order and send it for review when the proof is missing or doesn't match
- [ ] Keep a permanent record of the proof and every status change

**Review tools**

- [ ] Build a screen where reviewers can see the proof and approve, reject, refund or freeze an order

We build the review tools, but we don't make the decisions.

## 4. Add account health for buyers and sellers

- [ ] Track completed orders, late or failed transfers, refunds and disputes for each account
- [ ] Flag risky accounts for review
- [ ] Show accounts with no history as new, so they aren't mistaken for trusted ones

ID verification (KYC) isn't part of this work.

## 5. Run the closed Ticketmaster test

Use only our own test accounts. No real users.

- [ ] Buy test tickets with the approved card
- [ ] Complete a sale from listing to purchase
- [ ] Complete a ticket transfer and confirm it in the app
- [ ] Complete a refund
- [ ] Test the failures: late transfer, wrong ticket, missing proof and a cancelled transfer
- [ ] Save proof of each result and send it to Omer

## 6. Finish the essential security fixes

The beta can't open until these are done and shown to Omer.

- [ ] Require two-factor login for admin accounts
- [ ] Make sure users can only see their own orders and tickets
- [ ] Make ticket files private
- [ ] Replace old keys and passwords
- [ ] Set up daily backups, and test restoring one
- [ ] Prepare a short demo showing that each fix works

## 7. Open the invited beta

- [ ] Limit the app to invited users
- [ ] Get Omer's written approval, then open the beta
- [ ] Log and fix the problems users report
- [ ] Keep the app closed to the public until Omer approves the public launch in writing

## 8. Automate payouts and refunds

- [ ] Pay sellers automatically after the event
- [ ] Refund buyers automatically if the ticket never arrives
- [ ] Stop the payout when an order is frozen or disputed
- [ ] Make sure no order can be paid out or refunded twice

## 9. Add Superboletos

- [ ] Test a real Superboletos transfer, and save the emails and screens
- [ ] Add the same listing, transfer and proof checks used for Ticketmaster
- [ ] Test a sale, a transfer and a refund

## 10. Improve website SEO and AEO

- [ ] Set up event pages so Google can find and index them
- [ ] Add structured event data to each event page
- [ ] Write clear page titles, descriptions and answers that AI tools like ChatGPT can use

## 11. Move to self-hosting

- [ ] Write a plan covering cost, backups, downtime, how to roll back, and ongoing support
- [ ] Get Omer's written approval before moving anything
- [ ] Move the app, database and cache to Ticket-Tock's own servers
- [ ] Check that all data moved correctly, and that backups and rollback work

## 12. Complete the full security hardening

- [ ] Test the whole app for weaknesses
- [ ] Test the new servers for weaknesses
- [ ] Fix the serious issues, then test them again

## 13. Make the final fixes

- [ ] Fix the problems found during the first weeks of sales
- [ ] Update the documentation for handover

## 14. Build WonDamus

Don't start building until the Ticket-Tock work above is done. Omer will tell you if that changes.

- [ ] Review the prototype and send Omer your input
- [ ] List what the first version includes, for Omer to approve in writing
- [ ] Build and launch the first version
- [ ] Continue with fixes, updates and enhancements

## Every week

- [ ] Send Omer a short update: what was done, what's next, and what's blocked

## Not our work

We don't handle manual ticket and order decisions, customer support, ads, legal or accounting. If you're asked for any of these, or for something not listed here, check with Omer first.

---

# Where we stand (our notes, not part of the client's list)

Updated 2026-12-29 from the code on `feature/resale-mvp`. Everything here is local: nothing is deployed. The boxes above stay unticked until an item is finished and, where the list asks for it, shown to Omer.

**Built** = in the code and tested locally with test data. **Partly** = something is missing. **Not started** = nothing found in the code. **Outside the code** = needs a person or an account.

| Section | Item | Status | What is missing |
|---|---|---|---|
| 1 | Stripe can pay Mexico, allows resale | Partly | Finding: Mexican sellers need a Mexican Stripe account with Connect. The test account is US without Connect. The client's real account and Stripe's resale approval are not checked |
| 1 | Review flows, list changes | Partly | Flows were reviewed and rebuilt (`plan.md`); no list sent to Omer that we know of |
| 1 | Security problem list | Written, not sent | Eight problems to fix, two urgent: `security-review.md`. Send it to Omer |
| 1 | Real Ticketmaster transfer | Outside the code | Needs two accounts, one real ticket, saved emails and screens |
| 2 | Simplify sign-up, selling, buying | Partly | New web pages exist; no dedicated simplification pass. The mobile app can't start seller payout setup |
| 3 | Event, venue, date, seat | Built | |
| 3 | Quantity | Not started | One listing is one ticket |
| 3 | Proof the ticket can be transferred | Built | Two screenshots plus the seller's confirmation |
| 3 | Block non-transferable tickets | Built | Relies on the seller's answer and admin review |
| 3 | Save as draft until transfer opens | Not started | |
| 3 | Same ticket listed twice | Partly | Catches the same order reference + ticket text. A seller who types either one differently gets past it |
| 3 | Hold payment until after the event | Built | Held until event end + 72 hours |
| 3 | Where to send, deadline | Partly | 24 hours, at least 30 minutes before event; seller email/reminder added locally, real delivery not tested |
| 3 | Proof from both sides | Built | |
| 3 | Match proof to the order | Partly | Admin match attestation for completed transfer, recipient, event/date, seat and quantity implemented; real evidence not tested |
| 3 | Order status tracking | Built | |
| 3 | Freeze when proof is missing or wrong | Partly | New orders hold unless completed proof is approved and buyer email delivered; overdue unresolved proof or terminal notice failures go to review. Generic freeze button pending |
| 3 | Permanent record of proof and changes | Partly | Review decisions recorded with timestamps and reviewer; previous screenshot versions and full status history not archived |
| 3 | Review screen | Partly | Added completed-transfer review queue, approve/reject/request corrected proof; generic freeze button pending |
| 4 | Account health | Not started | |
| 5 | Closed Ticketmaster test | Not started | Only simulated so far. Sale, refund and missed transfer passed with Stripe test cards |
| 6 | Two-factor login for admins | Not started | |
| 6 | Users only see their own orders | Partly | Resale orders check the buyer or seller; the rest is not audited |
| 6 | Ticket files private | Partly | Resale proof is admin-only; other files are not audited |
| 6 | Replace keys, backups, demo | Not started | |
| 7 | Invite-only beta | Not started | |
| 8 | Automatic payouts | Partly | Built but switched off. Tested only with a stand-in for Stripe |
| 8 | Automatic refund if not delivered | Built | |
| 8 | Stop payout on freeze or dispute | Partly | Open reports and card disputes stop it. A dispute after payout is not recovered |
| 8 | Never paid or refunded twice | Built | Needs one real Stripe payout to prove it |
| 9 | Superboletos | Not started | Only Ticketmaster is accepted. Do this after the sections above |
| 10 | SEO and AEO | Not started | Old event pages are hidden, and resale has no page per event yet |
| 11–13 | Self-hosting, hardening, final fixes | Not started | |
| 14 | WonDamus | Not started | On hold until Ticket-Tock is done |

## Points to settle with Omer

- **Written approval:** the resale-only model, Mexico only, the fees, admin review and the 72-hour hold all change behavior. Get Omer's written OK before any of it goes live.
- **Client's repository:** this copy of the project has no remote, so the work is only on this Mac.

## Suggested next steps, in the list's order

1. Security review of the current code, then send Omer the list.
2. Check the client's real Stripe account.
3. Do the real Ticketmaster transfer and keep every screen: it shows what the proof looks like, which the matching step needs.
4. Then finish section 3: matching proof, quantity, drafts, history, freeze button.

### Update: reviewed-transfer confirmation flow (2026-12-29)
Locally implemented seller payment-triggered email/push, admin completed-transfer proof review, seller resubmission, buyer approval/reminder notifications, optional buyer platform confirmation, and payout gates requiring confirmed email delivery plus approved proof and no dispute. This advances sections 2–3 and 8; existing status table should be read with this checkpoint. Do not mark client items done until dedicated test-account end-to-end verification and Omer's written approval. Permanent proof history, generic order freeze, admin MFA and full security review are still outstanding. The real Stripe Connect payout remains off.
