import "server-only"
import { ORDER_NOTICE_KINDS, orderNoticeFilter, type OrderNoticeKind } from "@/lib/commerce/externalOrderRules"
import { dbConnect } from "@/lib/dbConnect"
import { getExternalOrderNoticeDelivery, sendExternalOrderNoticeEmail } from "@/lib/email"
import { sendPushNotification } from "@/lib/notifications/sendPushNotification"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import User from "@/models/User"

const HOUR = 3600000
export async function sendOrderNotice(kind: OrderNoticeKind, orderId: unknown, now = new Date()) {
  await dbConnect()
  const sent = `${kind}NoticeAt`
  const attempt = `${kind}NoticeAttemptAt`
  const order = await ExternalResaleOrder.findOneAndUpdate(
    { _id: orderId, ...orderNoticeFilter(kind, now) }, { $set: { [attempt]: now } }, { new: true },
  ).lean()
  if (!order) return false
  const seller = kind.startsWith("seller")
  const [user, listing] = await Promise.all([
    User.findById(seller ? order.sellerId : order.buyerId).select("email accountStatus emailVerified").lean(),
    ExternalResaleListing.findById(order.listingId).select("event ticketLabel").lean(),
  ])
  const base = (process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "")
  if (!base || !user?.email || user.accountStatus !== "active" || !user.emailVerified || !listing) throw new Error("order_notice_missing_recipient")
  // All new contracts are Mexican. Use Mexican Spanish and venue-local date.
  const fmt = (date: Date | null) => date ? new Intl.DateTimeFormat("es-MX", {
    dateStyle: "full", timeStyle: "short", timeZone: listing.event.timeZone ?? "America/Mexico_City",
  }).format(date) : ""
  const event = `${listing.event.name} — ${listing.ticketLabel}`
  const path = `/resale/other-app-tickets?order=${order._id}`
  const subject = seller
    ? kind === "sellerPaid" ? "¡Vendiste tu boleto! Transfiérelo ahora" : "Recordatorio: transfiere tu boleto"
    : kind === "buyerApproved" ? "Transferencia revisada: revisa tu boleto" : kind === "buyerEvent" ? "Recordatorio antes del evento: revisa tu boleto" : "Último recordatorio: revisa tu boleto"
  const lines = seller
    ? [event, `Transfiere el boleto manualmente por Ticketmaster a: ${order.transferRecipientEmail ?? ""}.`,
       `Fecha límite: ${fmt(order.transferDeadlineAt)}.`, "Sube el comprobante en Ticket-Tock. Cuando el comprador acepte en Ticketmaster, presenta el comprobante de transferencia completada."]
    : [event, "Revisamos el comprobante del vendedor. Comprueba que el boleto esté en tu cuenta de Ticketmaster.",
       "En Ticket-Tock puedes confirmar que lo recibiste o reportar cualquier problema. Si no reportas un problema antes del plazo, el pago podrá liberarse al vendedor.",
       "El plazo es de al menos 72 horas después del evento y 24 horas después de la notificación de aprobación. Consulta la fecha exacta en tu pedido."]
  const emailId = await sendExternalOrderNoticeEmail({
    email: user.email, subject, lines, orderUrl: base + path,
    // A sale that went on after an early report has a second deadline.
    idempotencyKey: `external-order-${order._id}-${kind}${kind === "sellerDeadline" ? `-${order.transferDeadlineAt?.getTime()}` : ""}`,
  })
  // Record acceptance; cron verifies delivery before release.
  await ExternalResaleOrder.updateOne({ _id: order._id, [attempt]: now, [sent]: null }, {
    $set: { [sent]: now, ...(kind === "buyerApproved" ? {
      buyerApprovedNoticeEmailId: emailId, buyerApprovedNoticeDeliveryStatus: "queued",
    } : {}) },
  })
  await sendPushNotification({
    userId: (seller ? order.sellerId : order.buyerId).toString(), title: subject,
    body: event, url: path, tag: `external-order-${order._id}-${kind}`,
  }).catch(error => console.error("Order notice push failed:", error))
  return true
}

// Until Resend confirms delivery, keep the order held. Bounced, failed and
// suppressed notices appear in the admin table and need manual resolution.
// Poll only unverified notices; no buyer email is sent during this check.
async function verifyBuyerNoticeDelivery(now: Date) {
  const pending = await ExternalResaleOrder.find({
    transferReviewRequired: true, transferReviewStatus: "approved",
    status: { $in: ["transfer_sent", "delivered"] },
    buyerApprovedNoticeEmailId: { $ne: null }, buyerApprovedNoticeDeliveredAt: null,
    buyerApprovedNoticeDeliveryStatus: { $nin: ["bounced", "failed", "suppressed", "canceled", "complained"] },
    $or: [{ buyerApprovedNoticeCheckedAt: null }, { buyerApprovedNoticeCheckedAt: { $lte: new Date(+now - 10 * 60000) } }],
  }).select("_id buyerApprovedNoticeEmailId").limit(100).lean()
  for (const order of pending) {
    try {
      const id = order.buyerApprovedNoticeEmailId
      if (!id) continue
      const status = await getExternalOrderNoticeDelivery(id)
      const delivered = ["delivered", "opened", "clicked"].includes(status)
      await ExternalResaleOrder.updateOne({
        _id: order._id, buyerApprovedNoticeEmailId: id, buyerApprovedNoticeDeliveredAt: null,
      }, {
        $set: { buyerApprovedNoticeDeliveryStatus: status, buyerApprovedNoticeCheckedAt: now,
          ...(delivered ? { buyerApprovedNoticeDeliveredAt: now } : {}) },
        // Allow at least 24 hours to dispute after verified notification.
        ...(delivered ? { $max: { payoutEligibleAt: new Date(+now + 24 * HOUR) } } : {}),
      })
    } catch (error) {
      await ExternalResaleOrder.updateOne({ _id: order._id, buyerApprovedNoticeDeliveredAt: null }, {
        $set: { buyerApprovedNoticeCheckedAt: now },
      })
      console.error("Buyer notice delivery check deferred:", order._id.toString(), error)
    }
  }
}

export async function sendDueOrderNotices(now = new Date()) {
  for (const kind of ORDER_NOTICE_KINDS) {
    const orders = await ExternalResaleOrder.find(orderNoticeFilter(kind, now)).select("_id").limit(100).lean()
    for (const order of orders) {
      try { await sendOrderNotice(kind, order._id, now) }
      catch (error) { console.error("Order notice deferred:", kind, order._id.toString(), error) }
    }
  }
  await verifyBuyerNoticeDelivery(now)
}
