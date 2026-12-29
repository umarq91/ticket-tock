// models/User.ts

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

export const USER_ROLES = [
  "customer",
  "promoter",
  "rep",
  "admin",
] as const

export const ACCOUNT_STATUSES = [
  "active",
  "suspended",
  "pending",
] as const

export const PROMOTER_STATUSES = [
  "not_applicable",
  "pending",
  "approved",
  "rejected",
] as const

export type UserRole =
  (typeof USER_ROLES)[number]

export type AccountStatus =
  (typeof ACCOUNT_STATUSES)[number]

export type PromoterStatus =
  (typeof PROMOTER_STATUSES)[number]

export interface IUser {
  name: string
  email: string
  passwordHash:
  | string
  | null
  googleId:
  | string
  | null
  appleId:
  | string
  | null
  role: UserRole
  accountStatus: AccountStatus
  promoterStatus: PromoterStatus
  customerServiceFeeRateBps:
  | number
  | null

  platformCommissionRateBps:
  | number
  | null
  emailVerified: Date | null
  image: string | null
  lastLoginAt: Date | null
  acceptedTermsAt: Date
  acceptedTermsVersion: string
  acceptedPromoterTermsAt:
  | Date
  | null

  acceptedPromoterTermsVersion:
  | string
  | null
  createdAt: Date
  updatedAt: Date
  sessionVersion: number
  stripeCustomerId:
  | string
  | null

  // TockMission (referral program). Null until TOCKMISSION_ENABLED creates
  // them; the referral itself is recorded in the Referral collection.
  referralCode:
  | string
  | null

  // Who referred this account. Set once, on the first attribution, and
  // never changed.
  referredByUserId:
  | Types.ObjectId
  | null

  referralAttributedAt:
  | Date
  | null

  // Promoter perk: 0% platform commission for life, earned by bringing a
  // verified promoter who then sells tickets. While set, the commission
  // stays at 0 whatever the defaults or admin edits say.
  lifetimeZeroCommissionAt:
  | Date
  | null

  lifetimeZeroCommissionReferralId:
  | Types.ObjectId
  | null
}

const UserSchema =
  new Schema<IUser>(
    {
      name: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 80,
      },

      email: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        maxlength: 254,
      },

      passwordHash: {
        type: String,
        default: null,
        select: false,
      },

      googleId: {
        type: String,
        default: null,
        trim: true,
      },

      appleId: {
        type: String,
        default: null,
        trim: true,
      },

      role: {
        type: String,
        enum: USER_ROLES,
        default: "customer",
        required: true,
      },

      accountStatus: {
        type: String,
        enum: ACCOUNT_STATUSES,
        default: "active",
        required: true,
      },

      promoterStatus: {
        type: String,
        enum: PROMOTER_STATUSES,
        default: "not_applicable",
        required: true,
      },

      customerServiceFeeRateBps: {
        type: Number,
        default: null,
        min: 0,
        max: 10000,

        validate: {
          validator(
            value:
              | number
              | null,
          ) {
            return (
              value === null ||
              Number.isInteger(
                value,
              )
            )
          },

          message:
            "Customer service fee rate must be a whole number of basis points.",
        },
      },

      platformCommissionRateBps: {
        type: Number,
        default: null,
        min: 0,
        max: 10000,

        validate: {
          validator(
            value:
              | number
              | null,
          ) {
            return (
              value === null ||
              Number.isInteger(
                value,
              )
            )
          },

          message:
            "Platform commission rate must be a whole number of basis points.",
        },
      },

      emailVerified: {
        type: Date,
        default: null,
      },

      image: {
        type: String,
        default: null,
      },

      lastLoginAt: {
        type: Date,
        default: null,
      },

      acceptedTermsAt: {
        type: Date,
        required: true,
      },

      acceptedTermsVersion: {
        type: String,
        required: true,
        trim: true,
      },

      acceptedPromoterTermsAt: {
        type: Date,
        default: null,
      },

      acceptedPromoterTermsVersion: {
        type: String,
        default: null,
        trim: true,
      },

      sessionVersion: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },
      stripeCustomerId: {
        type: String,
        default: null,
        trim: true,
      },

      referralCode: {
        type: String,
        default: null,
        trim: true,
        uppercase: true,
      },

      referredByUserId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      referralAttributedAt: {
        type: Date,
        default: null,
      },

      lifetimeZeroCommissionAt: {
        type: Date,
        default: null,
      },

      lifetimeZeroCommissionReferralId: {
        type: Schema.Types.ObjectId,
        ref: "Referral",
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

UserSchema.index(
  { email: 1 },
  { unique: true },
)

UserSchema.index(
  {
    stripeCustomerId: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      stripeCustomerId: {
        $type: "string",
      },
    },
  },
)

UserSchema.index(
  {
    googleId: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      googleId: {
        $type: "string",
      },
    },
  },
)

UserSchema.index(
  {
    appleId: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      appleId: {
        $type: "string",
      },
    },
  },
)

// TockMission promoter perk: once earned, the platform commission stays at
// 0% for life. Enforced here so an admin edit or new default can't raise
// it by accident.
UserSchema.pre(
  "save",
  function keepLifetimeZeroCommission() {
    if (
      this.lifetimeZeroCommissionAt &&
      this.platformCommissionRateBps !== 0
    ) {
      this.platformCommissionRateBps = 0
    }
  },
)

UserSchema.index(
  {
    referralCode: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      referralCode: {
        $type: "string",
      },
    },
  },
)

UserSchema.index(
  {
    referredByUserId: 1,
  },
  {
    partialFilterExpression: {
      referredByUserId: {
        $type: "objectId",
      },
    },
  },
)

const User =
  (models.User as
    | Model<IUser>
    | undefined) ??
  model<IUser>(
    "User",
    UserSchema,
  )

export default User