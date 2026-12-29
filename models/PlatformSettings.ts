import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

export const PLATFORM_SETTINGS_KEY =
  "platform"

export interface IPlatformSettings {
  key:
    typeof PLATFORM_SETTINGS_KEY

  customerServiceFeeRateBps:
    number

  platformCommissionRateBps:
    number

  updatedBy:
    | Types.ObjectId
    | null

  createdAt: Date
  updatedAt: Date
}

const PlatformSettingsSchema =
  new Schema<IPlatformSettings>(
    {
      key: {
        type: String,
        required: true,
        unique: true,
        immutable: true,
        default:
          PLATFORM_SETTINGS_KEY,
      },

      customerServiceFeeRateBps: {
        type: Number,
        required: true,
        default: 1100,
        min: 0,
        max: 10000,

        validate: {
          validator(
            value: number,
          ) {
            return Number.isInteger(
              value,
            )
          },

          message:
            "Customer service fee rate must be a whole number of basis points.",
        },
      },

      platformCommissionRateBps: {
        type: Number,
        required: true,
        default: 700,
        min: 0,
        max: 10000,

        validate: {
          validator(
            value: number,
          ) {
            return Number.isInteger(
              value,
            )
          },

          message:
            "Platform commission rate must be a whole number of basis points.",
        },
      },

      updatedBy: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },
    },

    {
      timestamps: true,
      versionKey: false,
    },
  )

const PlatformSettings =
  (models.PlatformSettings as
    | Model<IPlatformSettings>
    | undefined) ??
  model<IPlatformSettings>(
    "PlatformSettings",
    PlatformSettingsSchema,
  )

export default PlatformSettings