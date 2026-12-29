// Shared by the support list and ticket pages (server and client).

export const CLOSED_SUPPORT_STATUSES = new Set(["resolved", "closed"])

/** Chip tone for a ticket status: amber when it waits on the customer. */
export function supportStatusTone(status: string): "lime" | "warning" | undefined {
  if (status === "waiting_on_customer") return "warning"
  if (CLOSED_SUPPORT_STATUSES.has(status)) return undefined
  return "lime"
}
