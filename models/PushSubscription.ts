import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

export interface IPushSubscription {
  userId:
    Types.ObjectId

  endpoint:
    string

  expirationTime:
    | number
    | null

  keys: {
    p256dh:
      string

    auth:
      string
  }

  userAgent:
    | string
    | null

  active:
    boolean

  lastUsedAt:
    Date

  createdAt:
    Date

  updatedAt:
    Date
}

const PushSubscriptionSchema =
  new Schema<IPushSubscription>(
    {
      userId: {
        type:
          Schema.Types.ObjectId,

        ref:
          "User",

        required:
          true,

        index:
          true,
      },

      endpoint: {
        type:
          String,

        required:
          true,

        unique:
          true,

        trim:
          true,
      },

      expirationTime: {
        type:
          Number,

        default:
          null,
      },

      keys: {
        p256dh: {
          type:
            String,

          required:
            true,

          trim:
            true,
        },

        auth: {
          type:
            String,

          required:
            true,

          trim:
            true,
        },
      },

      userAgent: {
        type:
          String,

        default:
          null,

        trim:
          true,

        maxlength:
          1000,
      },

      active: {
        type:
          Boolean,

        required:
          true,

        default:
          true,

        index:
          true,
      },

      lastUsedAt: {
        type:
          Date,

        required:
          true,

        default:
          Date.now,
      },
    },

    {
      timestamps:
        true,

      versionKey:
        false,
    },
  )

PushSubscriptionSchema.index({
  userId:
    1,

  active:
    1,

  updatedAt:
    -1,
})

const PushSubscription =
  (models.PushSubscription as
    | Model<IPushSubscription>
    | undefined) ??
  model<IPushSubscription>(
    "PushSubscription",
    PushSubscriptionSchema,
  )

export default PushSubscription