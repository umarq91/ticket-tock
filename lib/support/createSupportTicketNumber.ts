// lib/support/createSupportTicketNumber.ts

import {
  randomBytes,
} from "crypto"

export function createSupportTicketNumber() {
  const date =
    new Date()
      .toISOString()
      .slice(0, 10)
      .replaceAll("-", "")

  const random =
    randomBytes(4)
      .toString("hex")
      .toUpperCase()

  return `TT-${date}-${random}`
}