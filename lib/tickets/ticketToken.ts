// lib/tickets/ticketToken.ts

import {
  createHash,
  createHmac,
  timingSafeEqual,
} from "crypto"

function getTicketSecret() {
  const secret =
    process.env
      .TICKET_QR_SECRET

  if (!secret) {
    throw new Error(
      "TICKET_QR_SECRET is not configured.",
    )
  }

  return secret
}

export function createTicketToken(
  publicId: string,
) {
  const signature =
    createHmac(
      "sha256",
      getTicketSecret(),
    )
      .update(publicId)
      .digest("base64url")

  return `${publicId}.${signature}`
}

export function hashTicketToken(
  token: string,
) {
  return createHash(
    "sha256",
  )
    .update(token)
    .digest("hex")
}

export function verifyTicketToken(
  token: string,
) {
  const separatorIndex =
    token.lastIndexOf(".")

  if (separatorIndex <= 0) {
    return null
  }

  const publicId =
    token.slice(
      0,
      separatorIndex,
    )

  const receivedToken =
    Buffer.from(token)

  const expectedToken =
    Buffer.from(
      createTicketToken(
        publicId,
      ),
    )

  if (
    receivedToken.length !==
    expectedToken.length
  ) {
    return null
  }

  return timingSafeEqual(
    receivedToken,
    expectedToken,
  )
    ? publicId
    : null
}