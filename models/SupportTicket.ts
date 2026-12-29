// models/SupportTicket.ts

import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose"

import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_STATUSES,
} from "@/types/support-ticket"

const SupportTicketSchema =
  new Schema(
    {
      ticketNumber: {
        type: String,
        required: true,
        unique: true,
        index: true,
        trim: true,
        uppercase: true,
      },

      createdById: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      assignedToId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        default: null,
        index: true,
      },

      subject: {
        type: String,
        required: true,
        trim: true,
        minlength: 4,
        maxlength: 160,
      },

      category: {
        type: String,
        enum:
          SUPPORT_TICKET_CATEGORIES,
        required: true,
        index: true,
      },

      priority: {
        type: String,
        enum:
          SUPPORT_TICKET_PRIORITIES,
        required: true,
        default: "normal",
        index: true,
      },

      status: {
        type: String,
        enum:
          SUPPORT_TICKET_STATUSES,
        required: true,
        default: "open",
        index: true,
      },

      lastMessageAt: {
        type: Date,
        required: true,
        default: Date.now,
        index: true,
      },

      lastMessageById: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },

      customerUnread: {
        type: Boolean,
        required: true,
        default: false,
      },

      staffUnread: {
        type: Boolean,
        required: true,
        default: true,
        index: true,
      },

      resolvedAt: {
        type: Date,
        default: null,
      },

      closedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

SupportTicketSchema.index({
  createdById: 1,
  status: 1,
  lastMessageAt: -1,
})

SupportTicketSchema.index({
  assignedToId: 1,
  status: 1,
  lastMessageAt: -1,
})

SupportTicketSchema.index({
  status: 1,
  priority: -1,
  lastMessageAt: -1,
})

export type SupportTicketDocument =
  InferSchemaType<
    typeof SupportTicketSchema
  >

const SupportTicket =
  (
    models.SupportTicket as
      | Model<SupportTicketDocument>
      | undefined
  ) ??
  model<SupportTicketDocument>(
    "SupportTicket",
    SupportTicketSchema,
  )

export default SupportTicket