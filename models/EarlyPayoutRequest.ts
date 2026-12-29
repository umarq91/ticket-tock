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

export const EARLY_PAYOUT_REQUEST_STATUSES =
  [
    "requested",
    "approved",
    "rejected",
    "processing",
    "transferred",
    "failed",
    "cancelled",
  ] as const

export type EarlyPayoutRequestStatus =
  (typeof EARLY_PAYOUT_REQUEST_STATUSES)[number]

export interface IEarlyPayoutRequest {
  promoterId:
    Types.ObjectId

  currency:
    CommerceCurrency

  ledgerEntryIds:
    Types.ObjectId[]

  pendingAmount: number
  recoveryOffset: number
  requestedAmount: number

  approvedTransferAmount:
    | number
    | null

  settlementId:
    | Types.ObjectId
    | null

  status:
    EarlyPayoutRequestStatus

  requestedAt: Date

  reviewedBy:
    | Types.ObjectId
    | null

  reviewedAt:
    | Date
    | null

  approvedAt:
    | Date
    | null

  rejectedAt:
    | Date
    | null

  completedAt:
    | Date
    | null

  reviewNote:
    | string
    | null

  failureReason:
    | string
    | null

  createdAt: Date
  updatedAt: Date
}

const EarlyPayoutRequestSchema =
  new Schema<IEarlyPayoutRequest>(
    {
      promoterId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "User",
        required:
          true,
        index:
          true,
      },

      currency: {
        type:
          String,
        enum:
          COMMERCE_CURRENCIES,
        required:
          true,
      },

      ledgerEntryIds: {
        type: [
          {
            type:
              Schema.Types.ObjectId,
            ref:
              "LedgerEntry",
            required:
              true,
          },
        ],
        required:
          true,
        validate: {
          validator(
            values:
              Types.ObjectId[],
          ) {
            return (
              values.length >
              0
            )
          },
          message:
            "An early payout requires ledger entries.",
        },
      },

      pendingAmount: {
        type:
          Number,
        required:
          true,
        min:
          1,
      },

      recoveryOffset: {
        type:
          Number,
        required:
          true,
        default:
          0,
        min:
          0,
      },

      requestedAmount: {
        type:
          Number,
        required:
          true,
        min:
          1,
      },

      approvedTransferAmount: {
        type:
          Number,
        default:
          null,
        min:
          0,
      },

      settlementId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "Settlement",
        default:
          null,
      },

      status: {
        type:
          String,
        enum:
          EARLY_PAYOUT_REQUEST_STATUSES,
        required:
          true,
        default:
          "requested",
        index:
          true,
      },

      requestedAt: {
        type:
          Date,
        required:
          true,
        default:
          Date.now,
      },

      reviewedBy: {
        type:
          Schema.Types.ObjectId,
        ref:
          "User",
        default:
          null,
      },

      reviewedAt: {
        type:
          Date,
        default:
          null,
      },

      approvedAt: {
        type:
          Date,
        default:
          null,
      },

      rejectedAt: {
        type:
          Date,
        default:
          null,
      },

      completedAt: {
        type:
          Date,
        default:
          null,
      },

      reviewNote: {
        type:
          String,
        default:
          null,
        trim:
          true,
        maxlength:
          1000,
      },

      failureReason: {
        type:
          String,
        default:
          null,
      },
    },
    {
      timestamps:
        true,
      versionKey:
        false,
    },
  )

EarlyPayoutRequestSchema.index({
  promoterId:
    1,
  currency:
    1,
  status:
    1,
  createdAt:
    -1,
})

EarlyPayoutRequestSchema.index(
  {
    promoterId:
      1,
    currency:
      1,
  },
  {
    unique:
      true,
    partialFilterExpression: {
      status: {
        $in: [
          "requested",
          "approved",
          "processing",
        ],
      },
    },
  },
)

EarlyPayoutRequestSchema.index(
  {
    settlementId:
      1,
  },
  {
    unique:
      true,
    partialFilterExpression: {
      settlementId: {
        $type:
          "objectId",
      },
    },
  },
)

const EarlyPayoutRequest =
  (models.EarlyPayoutRequest as
    | Model<IEarlyPayoutRequest>
    | undefined) ??
  model<IEarlyPayoutRequest>(
    "EarlyPayoutRequest",
    EarlyPayoutRequestSchema,
  )

export default EarlyPayoutRequest