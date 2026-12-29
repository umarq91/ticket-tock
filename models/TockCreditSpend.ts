// models/TockCreditSpend.ts
//
// TockCredit used on an order (lib/pricing/tockCreditSpending.ts). Held
// while the customer pays, spent once the order is paid, released if the
// checkout runs out. A refund gives credit back to the credits it came
// from (allocations[].returned), so each keeps its original expiry date.

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  COMMERCE_CURRENCIES,
  type CommerceCurrency,
} from "@/types/commerce"

export const TOCK_CREDIT_SPEND_STATUSES = [
  "held",
  "spent",
  "released",
] as const

export type TockCreditSpendStatus =
  (typeof TOCK_CREDIT_SPEND_STATUSES)[number]

export interface ITockCreditSpendAllocation {
  creditId: Types.ObjectId
  amount: number
  returned: number
}

export interface ITockCreditSpend {
  userId: Types.ObjectId
  orderId: Types.ObjectId
  currency: CommerceCurrency
  // Smallest currency unit: the sum of the allocations.
  amount: number
  returned: number
  status: TockCreditSpendStatus
  allocations: ITockCreditSpendAllocation[]
  spentAt: Date | null
  releasedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const AllocationSchema =
  new Schema<ITockCreditSpendAllocation>(
    {
      creditId: {
        type: Schema.Types.ObjectId,
        ref: "TockCredit",
        required: true,
      },
      amount: {
        type: Number,
        required: true,
        min: 1,
      },
      returned: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },
    },
    {
      _id: false,
    },
  )

const TockCreditSpendSchema =
  new Schema<ITockCreditSpend>(
    {
      userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },
      orderId: {
        type: Schema.Types.ObjectId,
        ref: "Order",
        required: true,
        // One spend per order: a retried checkout never holds credit twice.
        unique: true,
      },
      currency: {
        type: String,
        enum: COMMERCE_CURRENCIES,
        required: true,
      },
      amount: {
        type: Number,
        required: true,
        min: 1,
      },
      returned: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },
      status: {
        type: String,
        enum: TOCK_CREDIT_SPEND_STATUSES,
        required: true,
        default: "held",
        index: true,
      },
      allocations: {
        type: [AllocationSchema],
        required: true,
      },
      spentAt: {
        type: Date,
        default: null,
      },
      releasedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
    },
  )

TockCreditSpendSchema.index({
  "allocations.creditId": 1,
  status: 1,
})

const TockCreditSpend =
  (models.TockCreditSpend as Model<ITockCreditSpend>) ||
  model<ITockCreditSpend>(
    "TockCreditSpend",
    TockCreditSpendSchema,
  )

export default TockCreditSpend
