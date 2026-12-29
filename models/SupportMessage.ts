// models/SupportMessage.ts

import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose"

import {
  USER_ROLES,
} from "@/models/User"

const SupportMessageSchema =
  new Schema(
    {
      ticketId: {
        type:
          Schema.Types.ObjectId,
        ref: "SupportTicket",
        required: true,
        index: true,
      },

      authorId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      authorRole: {
        type: String,
        enum:
          USER_ROLES,
        required: true,
      },

      body: {
        type: String,
        required: true,
        trim: true,
        minlength: 1,
        maxlength: 10000,
      },

      internalNote: {
        type: Boolean,
        required: true,
        default: false,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

SupportMessageSchema.index({
  ticketId: 1,
  createdAt: 1,
})

export type SupportMessageDocument =
  InferSchemaType<
    typeof SupportMessageSchema
  >

const SupportMessage =
  (
    models.SupportMessage as
      | Model<SupportMessageDocument>
      | undefined
  ) ??
  model<SupportMessageDocument>(
    "SupportMessage",
    SupportMessageSchema,
  )

export default SupportMessage