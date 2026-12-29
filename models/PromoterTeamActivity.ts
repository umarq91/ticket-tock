// models/PromoterTeamActivity.ts
//
// Who did what on a promoter's account (Cantina build list item 6): every
// change a team member or the owner makes through team-aware routes, and
// every team change (invite, role, removal). Shown on the Team page.

import {
  Schema,
  Types,
  model,
  models,
  type Model,
} from "mongoose"

export interface IPromoterTeamActivity {
  ownerId: Types.ObjectId
  actorId: Types.ObjectId
  // e.g. "event.created", "event.updated", "team.invited".
  action: string
  eventId: Types.ObjectId | null
  // Short plain-text detail, e.g. the event title or the member's email.
  detail: string | null
  createdAt: Date
}

const PromoterTeamActivitySchema =
  new Schema<IPromoterTeamActivity>(
    {
      ownerId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
      actorId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
      action: {
        type: String,
        required: true,
        maxlength: 60,
      },
      eventId: {
        type: Schema.Types.ObjectId,
        ref: "Event",
        default: null,
      },
      detail: {
        type: String,
        default: null,
        maxlength: 300,
      },
    },
    {
      timestamps: {
        createdAt: true,
        updatedAt: false,
      },
    },
  )

PromoterTeamActivitySchema.index({
  ownerId: 1,
  createdAt: -1,
})

const PromoterTeamActivity =
  (models.PromoterTeamActivity as Model<IPromoterTeamActivity>) ||
  model<IPromoterTeamActivity>(
    "PromoterTeamActivity",
    PromoterTeamActivitySchema,
  )

export default PromoterTeamActivity
