// models/PromoterTeamMember.ts
//
// One person on a promoter's team (Cantina build list item 6). Invited by
// email; once they accept with their own TicketTock login, userId is set
// and status becomes "active". See lib/team/.

import {
  Schema,
  Types,
  model,
  models,
  type Model,
} from "mongoose"

import {
  TEAM_PERMISSIONS,
  TEAM_ROLES,
  type TeamPermission,
  type TeamRole,
} from "@/lib/team/permissions"

export const TEAM_MEMBER_STATUSES = [
  "invited",
  "active",
  "removed",
] as const

export type TeamMemberStatus =
  (typeof TEAM_MEMBER_STATUSES)[number]

export interface IPromoterTeamMember {
  // The promoter account (team owner).
  ownerId: Types.ObjectId
  // Set once the invite is accepted.
  userId: Types.ObjectId | null
  // Lowercase email the invite was sent to.
  email: string
  // Name shown in the team list until they accept.
  name: string | null
  role: TeamRole
  permissions: TeamPermission[]
  status: TeamMemberStatus
  // True while invited or active; false once removed. Backs the unique
  // index (simple filters work on every MongoDB version).
  live: boolean
  // SHA-256 of the invite token; cleared when accepted.
  inviteTokenHash: string | null
  inviteExpiresAt: Date | null
  invitedBy: Types.ObjectId
  acceptedAt: Date | null
  removedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const PromoterTeamMemberSchema =
  new Schema<IPromoterTeamMember>(
    {
      ownerId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },
      userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
        index: true,
      },
      email: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
        maxlength: 254,
      },
      name: {
        type: String,
        default: null,
        trim: true,
        maxlength: 120,
      },
      role: {
        type: String,
        enum: TEAM_ROLES,
        required: true,
      },
      permissions: {
        type: [
          {
            type: String,
            enum: TEAM_PERMISSIONS,
          },
        ],
        default: [],
      },
      status: {
        type: String,
        enum: TEAM_MEMBER_STATUSES,
        required: true,
        default: "invited",
      },
      live: {
        type: Boolean,
        required: true,
        default: true,
      },
      inviteTokenHash: {
        type: String,
        default: null,
        index: true,
      },
      inviteExpiresAt: {
        type: Date,
        default: null,
      },
      invitedBy: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
      acceptedAt: {
        type: Date,
        default: null,
      },
      removedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
    },
  )

// One live membership per email per team.
PromoterTeamMemberSchema.index(
  {
    ownerId: 1,
    email: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      live: true,
    },
  },
)

const PromoterTeamMember =
  (models.PromoterTeamMember as Model<IPromoterTeamMember>) ||
  model<IPromoterTeamMember>(
    "PromoterTeamMember",
    PromoterTeamMemberSchema,
  )

export default PromoterTeamMember
