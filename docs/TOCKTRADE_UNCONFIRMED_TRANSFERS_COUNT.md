# TockTrade: counting sales the buyer never confirmed (read-only)

Before the refund fix, a ticket-transfer sale from another app could be paid
out even though the buyer never confirmed receiving the ticket. This count
shows how many such sales exist on the live site, so the founder can decide
what to do with them **before** anything about them changes.

The count only **reads**. It changes nothing, sends nothing and refunds
nothing.

## What it counts

Sales of tickets from other apps, delivered by transfer, where the buyer
never confirmed receiving the ticket and no claim was decided for the
seller, split into three groups:

| Group | Meaning |
|---|---|
| `1. waiting at sent` | The seller tapped "sent"; the money is still held. |
| `2. due, not paid yet` | Released to the "Manual payouts" list, not paid yet. |
| `3. already paid` | The seller has already been paid. |

Each line also shows the currency, how many sales, the total the sellers
would get or got (`sellerMoney`), and the total the buyers paid
(`buyerPaid`). Chilean pesos are whole pesos (no cents).

`rule` says whether the seller tapped "sent" before the fix (`before fix`)
or after it (`after fix`). Before the fix is deployed, everything shows
`before fix`.

## How to run it (MongoDB Atlas, in the browser)

1. Sign in at cloud.mongodb.com and open the project the **live** site uses.
2. Click **Data Explorer** (or **Browse Collections**).
3. Open the **live** database (the one named in the live Vercel project's
   `MONGODB_DB_NAME` setting), then the collection **externalresaleorders**.
4. Click the **Aggregations** tab.
5. Switch the editor to text mode (the **</> Text** toggle).
6. Delete anything in the editor, paste the block below, and wait for the
   preview on the right. That preview is the answer. Don't click "Save" or
   "Export"; there is nothing to save.

```json
[
  {
    "$match": {
      "deliveryMethod": "platform_transfer",
      "buyerConfirmedAt": null,
      "claim.state": { "$ne": "resolved_seller" },
      "status": { "$in": ["transfer_sent", "payout_due", "paid_out"] }
    }
  },
  {
    "$group": {
      "_id": {
        "group": {
          "$switch": {
            "branches": [
              { "case": { "$eq": ["$status", "transfer_sent"] }, "then": "1. waiting at sent" },
              { "case": { "$eq": ["$status", "payout_due"] }, "then": "2. due, not paid yet" }
            ],
            "default": "3. already paid"
          }
        },
        "currency": "$currency",
        "rule": {
          "$cond": [
            { "$ifNull": ["$confirmationRequiredAt", false] },
            "after fix",
            "before fix"
          ]
        }
      },
      "orders": { "$sum": 1 },
      "sellerMoney": { "$sum": "$sellerProceeds" },
      "buyerPaid": { "$sum": "$buyerTotal" }
    }
  },
  { "$sort": { "_id.group": 1, "_id.currency": 1 } }
]
```

No results means there are no such sales.

### Optional: list the sales one by one

Same steps, with this block instead. It shows each sale's id, its group, the
event start, when the seller tapped "sent", and the money. Copy it into a
message to Claude if you want help deciding.

```json
[
  {
    "$match": {
      "deliveryMethod": "platform_transfer",
      "buyerConfirmedAt": null,
      "claim.state": { "$ne": "resolved_seller" },
      "status": { "$in": ["transfer_sent", "payout_due", "paid_out"] }
    }
  },
  {
    "$project": {
      "status": 1,
      "currency": 1,
      "eventStartsAt": 1,
      "transferSentAt": 1,
      "payoutEligibleAt": 1,
      "paidOutAt": 1,
      "sellerProceeds": 1,
      "buyerTotal": 1
    }
  },
  { "$sort": { "eventStartsAt": 1 } }
]
```

## The same count from a terminal (mongosh)

Only if you prefer a terminal: connect to the live cluster with `mongosh`,
run `use <live database name>`, then
`db.externalresaleorders.aggregate(<the first block above>)`.

## What happens to these sales after the fix is deployed

Until the founder decides, the fix leaves them exactly as they are:

- no reminder is sent to their buyers, they are not sent to review, and
  they are not refunded;
- sales waiting at "sent" still move to "Manual payouts" on their usual
  date, as before;
- but on "Manual payouts" they show "The buyer never confirmed receiving
  this transfer" and **Mark as paid is refused** for them;
- for sales still waiting at "sent", the buyer can now report "transfer
  not received" until 24 hours after the event starts (before, that closed
  when the event started);
- sales already paid are not touched.

What to do with them (pay, refund, or ask the buyer) is a separate decision.
