import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

export const NATIVE_PUSH_PLATFORMS = [
  "ios",
  "android",
] as const

export type NativePushPlatform =
  (typeof NATIVE_PUSH_PLATFORMS)[number]

export interface INativePushToken {
  userId:
    Types.ObjectId

  expoPushToken:
    string

  platform:
    NativePushPlatform

  projectId:
    string

  deviceName:
    string | null

  active:
    boolean

  lastUsedAt:
    Date

  createdAt:
    Date

  updatedAt:
    Date
}

const NativePushTokenSchema =
  new Schema<INativePushToken>(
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

      expoPushToken: {
        type:
          String,

        required:
          true,

        unique:
          true,

        trim:
          true,

        maxlength:
          500,
      },

      platform: {
        type:
          String,

        enum:
          NATIVE_PUSH_PLATFORMS,

        required:
          true,
      },

      projectId: {
        type:
          String,

        required:
          true,

        trim:
          true,

        maxlength:
          200,
      },

      deviceName: {
        type:
          String,

        default:
          null,

        trim:
          true,

        maxlength:
          200,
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

NativePushTokenSchema.index({
  userId:
    1,

  active:
    1,

  updatedAt:
    -1,
})

const NativePushToken =
  (models.NativePushToken as
    | Model<INativePushToken>
    | undefined) ??
  model<INativePushToken>(
    "NativePushToken",
    NativePushTokenSchema,
  )

export default NativePushToken