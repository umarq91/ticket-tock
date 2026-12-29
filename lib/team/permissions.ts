// lib/team/permissions.ts
//
// Promoter teams (Cantina build list item 6): a venue owner (the promoter
// account) invites people who sign in with their own TicketTock login and
// act for the owner with the permissions the owner gives them. No shared
// passwords. Payouts and bank details stay with the owner.
//
// Pure data and rules only (no database), so it can be tested directly.

export const TEAM_PERMISSIONS = [
  // Create new events (as drafts unless they can publish).
  "events.create",
  // Edit event details, images, dates and settings.
  "events.edit",
  // Submit / publish events so they go on sale.
  "events.publish",
  // Ticket types, prices, price drops and stages.
  "prices.edit",
  // Ticket counts and sales per event.
  "sales.view",
  // Money: revenue, fees and payout amounts.
  "revenue.view",
  // Buyer names and emails.
  "customers.view",
  // Cancel events and refund tickets.
  "refunds.manage",
  // Scan tickets at the door and see the live count.
  "checkin.scan",
  // Invite, change and remove team members.
  "team.manage",
] as const

export type TeamPermission =
  (typeof TEAM_PERMISSIONS)[number]

export const TEAM_ROLES = [
  "manager",
  "marketing",
  "door",
  "readonly",
] as const

export type TeamRole =
  (typeof TEAM_ROLES)[number]

// Starting switches for each role; the owner can change each person's.
export const ROLE_PRESETS: Record<
  TeamRole,
  TeamPermission[]
> = {
  // Everything the owner sees and does, except payouts and bank details.
  manager: [
    "events.create",
    "events.edit",
    "events.publish",
    "prices.edit",
    "sales.view",
    "revenue.view",
    "customers.view",
    "refunds.manage",
    "checkin.scan",
    "team.manage",
  ],

  // Events as drafts the owner publishes; ticket numbers, no money.
  marketing: [
    "events.create",
    "events.edit",
    "sales.view",
  ],

  // Scanning and the live count only.
  door: [
    "checkin.scan",
  ],

  // Dashboards and sales, no changes (accountant, investor).
  readonly: [
    "sales.view",
    "revenue.view",
  ],
}

export function isTeamPermission(
  value: unknown,
): value is TeamPermission {
  return (
    typeof value === "string" &&
    (TEAM_PERMISSIONS as readonly string[])
      .includes(value)
  )
}

export function isTeamRole(
  value: unknown,
): value is TeamRole {
  return (
    typeof value === "string" &&
    (TEAM_ROLES as readonly string[])
      .includes(value)
  )
}

// Keeps only known permissions, once each, in a stable order.
export function normalizePermissions(
  values: readonly unknown[],
): TeamPermission[] {
  return TEAM_PERMISSIONS.filter(
    (permission) =>
      values.includes(permission),
  )
}

// What someone may do for a promoter account.
export interface PromoterAccess {
  // The signed-in person.
  actorId: string
  // The promoter account (team owner) they act for.
  promoterId: string
  isOwner: boolean
  isAdmin: boolean
  permissions: TeamPermission[]
}

export function can(
  access: Pick<
    PromoterAccess,
    "isOwner" | "isAdmin" | "permissions"
  >,
  permission: TeamPermission,
) {
  return (
    access.isOwner ||
    access.isAdmin ||
    access.permissions.includes(
      permission,
    )
  )
}

export function ownerAccess(
  userId: string,
): PromoterAccess {
  return {
    actorId: userId,
    promoterId: userId,
    isOwner: true,
    isAdmin: false,
    permissions: [
      ...TEAM_PERMISSIONS,
    ],
  }
}
