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

export interface IPromoterAccount {
  promoterId: Types.ObjectId

  stripeConnectedAccountId:
  string

  countryCode: string

  defaultCurrency:
  CommerceCurrency

  detailsSubmitted:
  boolean

  transfersEnabled:
  boolean

  payoutsEnabled:
  boolean

  chargesEnabled:
  boolean

  requirementsCurrentlyDue:
  string[]

  requirementsPastDue:
  string[]

  requirementsPendingVerification:
  string[]

  lastSyncedAt:
  | Date
  | null

  disabledReason:
  | string
  | null

  onboardingCompletedAt:
  | Date
  | null

  // How this producer is paid: a Connect transfer, or a Stripe Global
  // Payouts bank payout (Mexico, Peru, …). Global Payouts producers never
  // have transfersEnabled, so the Connect settlement path skips them.
  payoutRoute:
  | "connect"
  | "global_payouts"
  | "manual_bank"

  // Global Payouts only: the producer's bank account at Stripe.
  payoutMethodId:
  | string
  | null

  // Closed bank-transfer payouts: only on old accounts.
  // Those accounts have no Stripe account, so stripeConnectedAccountId
  // holds a placeholder ("manual_<userId>").
  bankDetails:
  | {
    holderName: string
    holderRut: string
    bankName: string
    accountType:
    | "corriente"
    | "vista"
    | "ahorro"
    | "rut"
    accountNumber: string
    email: string
    updatedAt: Date | null
  }
  | null

  createdAt: Date
  updatedAt: Date
}

const PromoterAccountSchema =
  new Schema<IPromoterAccount>(
    {
      promoterId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        unique: true,
      },

      stripeConnectedAccountId: {
        type: String,
        required: true,
        unique: true,
        trim: true,
      },

      countryCode: {
        type: String,
        required: true,
        uppercase: true,
        minlength: 2,
        maxlength: 2,
      },

      defaultCurrency: {
        type: String,
        enum:
          COMMERCE_CURRENCIES,
        required: true,
        default: "MXN",
      },

      detailsSubmitted: {
        type: Boolean,
        required: true,
        default: false,
      },

      transfersEnabled: {
        type: Boolean,
        required: true,
        default: false,
        index: true,
      },

      payoutsEnabled: {
        type: Boolean,
        required: true,
        default: false,
      },

      chargesEnabled: {
        type: Boolean,
        required: true,
        default: false,
      },

      requirementsCurrentlyDue: {
        type: [
          String,
        ],
        required: true,
        default: [],
      },

      requirementsPastDue: {
        type: [
          String,
        ],
        required: true,
        default: [],
      },

      requirementsPendingVerification: {
        type: [
          String,
        ],
        required: true,
        default: [],
      },

      disabledReason: {
        type: String,
        default: null,
      },

      payoutRoute: {
        type: String,
        enum: [
          "connect",
          "global_payouts",
          "manual_bank",
        ],
        required: true,
        default: "connect",
      },

      payoutMethodId: {
        type: String,
        default: null,
      },

      bankDetails: {
        type: new Schema(
          {
            holderName: {
              type: String,
              trim: true,
            },
            holderRut: {
              type: String,
              trim: true,
            },
            bankName: {
              type: String,
              trim: true,
            },
            accountType: {
              type: String,
              enum: [
                "corriente",
                "vista",
                "ahorro",
                "rut",
              ],
            },
            accountNumber: {
              type: String,
              trim: true,
            },
            email: {
              type: String,
              trim: true,
            },
            updatedAt: {
              type: Date,
              default: null,
            },
          },
          {
            _id: false,
          },
        ),
        default: null,
      },

      onboardingCompletedAt: {
        type: Date,
        default: null,
      },

      lastSyncedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

const PromoterAccount =
  (models.PromoterAccount as
    | Model<IPromoterAccount>
    | undefined) ??
  model<IPromoterAccount>(
    "PromoterAccount",
    PromoterAccountSchema,
  )

export default PromoterAccount