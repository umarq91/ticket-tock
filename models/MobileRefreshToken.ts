// models/MobileRefreshToken.ts

import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose"

const mobileRefreshTokenSchema =
  new Schema(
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

            sessionVersion: {
        type:
          Number,

        required:
          true,

        min:
          0,
      },

      tokenHash: {
        type:
          String,

        required:
          true,

        unique:
          true,

        index:
          true,
      },

      familyId: {
        type:
          String,

        required:
          true,

        index:
          true,
      },

      expiresAt: {
        type:
          Date,

        required:
          true,

        index: {
          expires:
            0,
        },
      },

      revokedAt: {
        type:
          Date,

        default:
          null,
      },

      replacedByTokenHash: {
        type:
          String,

        default:
          null,
      },

      lastUsedAt: {
        type:
          Date,

        default:
          null,
      },

      userAgent: {
        type:
          String,

        default:
          null,

        maxlength:
          500,
      },
    },

    {
      timestamps:
        true,

      versionKey:
        false,
    },
  )

mobileRefreshTokenSchema.index({
  userId: 1,

  revokedAt: 1,

  expiresAt: 1,
})

mobileRefreshTokenSchema.index({
  familyId: 1,

  revokedAt: 1,
})

export type MobileRefreshTokenDocument =
  InferSchemaType<
    typeof mobileRefreshTokenSchema
  >

const MobileRefreshToken =
  (
    models.MobileRefreshToken as
      | Model<MobileRefreshTokenDocument>
      | undefined
  ) ??
  model<MobileRefreshTokenDocument>(
    "MobileRefreshToken",

    mobileRefreshTokenSchema,
  )

export default MobileRefreshToken