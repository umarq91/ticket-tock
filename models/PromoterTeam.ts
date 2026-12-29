// models/PromoterTeam.ts
//
// A promoter's team name, e.g. "California Cantina" (Cantina build list
// item 6). One per promoter account; members are in PromoterTeamMember.

import {
  Schema,
  Types,
  model,
  models,
  type Model,
} from "mongoose"

export interface IPromoterTeam {
  ownerId: Types.ObjectId
  name: string
  createdAt: Date
  updatedAt: Date
}

const PromoterTeamSchema =
  new Schema<IPromoterTeam>(
    {
      ownerId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        unique: true,
      },
      name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 80,
      },
    },
    {
      timestamps: true,
    },
  )

const PromoterTeam =
  (models.PromoterTeam as Model<IPromoterTeam>) ||
  model<IPromoterTeam>(
    "PromoterTeam",
    PromoterTeamSchema,
  )

export default PromoterTeam
