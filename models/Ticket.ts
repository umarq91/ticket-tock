// models/Ticket.ts

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  TICKET_STATUSES,
  type TicketStatus,
} from "@/types/commerce"

export interface ITicket {
  publicId: string
  qrTokenHash: string

  orderId: Types.ObjectId
  orderItemIndex: number

  customerId: Types.ObjectId
  promoterId: Types.ObjectId
  eventId: Types.ObjectId
  ticketTierId: Types.ObjectId

  previousTicketId:
  | Types.ObjectId
  | null

  replacementTicketId:
  | Types.ObjectId
  | null

  resaleListingId:
  | Types.ObjectId
  | null

  resaleGeneration: number

  acquisitionPrice: number

  acquisitionPaymentIntentId:
  string

  ticketNumber: number

  holderName:
  | string
  | null

  holderEmail:
  | string
  | null

  status: TicketStatus

  issuedAt: Date

  checkedInAt:
  | Date
  | null

  checkedInBy:
  | Types.ObjectId
  | null

  refundedAt:
  | Date
  | null

  resoldAt:
  | Date
  | null

  cancelledAt:
  | Date
  | null

  createdAt: Date
  updatedAt: Date
}

const TicketSchema =
  new Schema<ITicket>(
    {
      publicId: {
        type: String,
        required: true,
        unique: true,
        trim: true,
      },

      qrTokenHash: {
        type: String,
        required: true,
        unique: true,
        select: false,
      },

      orderId: {
        type:
          Schema.Types.ObjectId,
        ref: "Order",
        required: true,
        index: true,
      },

      orderItemIndex: {
        type: Number,
        required: true,
        min: 0,
      },

      customerId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      promoterId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      eventId: {
        type:
          Schema.Types.ObjectId,
        ref: "Event",
        required: true,
        index: true,
      },

      ticketTierId: {
        type:
          Schema.Types.ObjectId,
        ref: "TicketTier",
        required: true,
        index: true,
      },

      previousTicketId: {
        type:
          Schema.Types.ObjectId,
        ref: "Ticket",
        default: null,
        index: true,
      },

      replacementTicketId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "Ticket",
        default:
          null,
        index:
          true,
      },

      resaleListingId: {
        type:
          Schema.Types.ObjectId,
        ref: "ResaleListing",
        default: null,
        index: true,
      },

      resaleGeneration: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      acquisitionPrice: {
        type: Number,
        required: true,
        min: 0,
      },

      acquisitionPaymentIntentId: {
        type: String,
        required: true,
        trim: true,
        index: true,
      },

      ticketNumber: {
        type: Number,
        required: true,
        min: 1,
      },

      holderName: {
        type: String,
        default: null,
        trim: true,
        maxlength: 160,
      },

      holderEmail: {
        type: String,
        default: null,
        trim: true,
        lowercase: true,
      },

      status: {
        type: String,
        enum:
          TICKET_STATUSES,
        required: true,
        default: "active",
        index: true,
      },

      issuedAt: {
        type: Date,
        required: true,
        default: Date.now,
      },

      checkedInAt: {
        type: Date,
        default: null,
      },

      checkedInBy: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      refundedAt: {
        type: Date,
        default: null,
      },

      resoldAt: {
        type:
          Date,
        default:
          null,
      },

      cancelledAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

TicketSchema.index(
  {
    orderId: 1,
    orderItemIndex: 1,
    ticketNumber: 1,
  },
  {
    unique: true,
  },
)

TicketSchema.index({
  eventId: 1,
  status: 1,
})

const Ticket =
  (models.Ticket as
    | Model<ITicket>
    | undefined) ??
  model<ITicket>(
    "Ticket",
    TicketSchema,
  )

export default Ticket