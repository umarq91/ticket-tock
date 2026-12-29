import "server-only"

import { Resend } from "resend"

// Every Resend client is made here.
//
// Local development only: with EMAIL_DEV_INBOX set, every email goes to that
// one inbox, and the subject says who it was for. Without a verified domain,
// Resend only delivers to the account owner's address. Ignored in production.
export function createResendClient(apiKey: string) {
  const resend = new Resend(apiKey)
  const inbox = process.env.NODE_ENV === "production"
    ? undefined
    : process.env.EMAIL_DEV_INBOX?.trim()

  if (inbox) {
    const send = resend.emails.send.bind(resend.emails)
    resend.emails.send = ((payload, options) => send({
      ...payload,
      to: inbox,
      cc: undefined,
      bcc: undefined,
      subject: `[${[payload.to].flat().join(", ")}] ${payload.subject ?? ""}`,
    } as typeof payload, options)) as typeof resend.emails.send
  }

  return resend
}
