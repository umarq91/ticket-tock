// models/PasswordResetToken.ts

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

export interface IPasswordResetToken {
  userId: Types.ObjectId
  tokenHash: string
  expiresAt: Date
  createdAt: Date
}

const PasswordResetTokenSchema =
  new Schema<IPasswordResetToken>(
    {
      userId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      tokenHash: {
        type: String,
        required: true,
        unique: true,
      },

      expiresAt: {
        type: Date,
        required: true,
      },
    },
    {
      timestamps: {
        createdAt: true,
        updatedAt: false,
      },
      versionKey: false,
    },
  )

PasswordResetTokenSchema.index(
  {
    expiresAt: 1,
  },
  {
    expireAfterSeconds: 0,
  },
)

const PasswordResetToken =
  (models.PasswordResetToken as
    | Model<IPasswordResetToken>
    | undefined) ??
  model<IPasswordResetToken>(
    "PasswordResetToken",
    PasswordResetTokenSchema,
  )

export default PasswordResetToken