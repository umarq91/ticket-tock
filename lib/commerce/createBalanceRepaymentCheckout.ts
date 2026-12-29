import {
  Types,
} from "mongoose"

import {
  getPromoterFinancialBalance,
} from "@/lib/commerce/getPromoterFinancialBalances"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  stripe,
} from "@/lib/stripe"
import BalanceRepayment from "@/models/BalanceRepayment"
import User from "@/models/User"
import type {
  CommerceCurrency,
} from "@/types/commerce"

interface CreateBalanceRepaymentCheckoutParams {
  promoterId: string
  currency:
    CommerceCurrency
  locale: string
}

export class BalanceRepaymentError extends Error {
  code: string
  status: number

  constructor(
    code: string,
    status: number,
  ) {
    super(code)

    this.name =
      "BalanceRepaymentError"
    this.code =
      code
    this.status =
      status
  }
}

function getApplicationUrl() {
  const applicationUrl =
    process.env.APP_URL ??
    process.env
      .NEXT_PUBLIC_APP_URL

  if (!applicationUrl) {
    throw new Error(
      "NEXT_PUBLIC_APP_URL is not configured.",
    )
  }

  return applicationUrl.replace(
    /\/+$/,
    "",
  )
}

export async function createBalanceRepaymentCheckout({
  promoterId,
  currency,
  locale,
}: CreateBalanceRepaymentCheckoutParams) {
  if (
    !Types.ObjectId.isValid(
      promoterId,
    )
  ) {
    throw new BalanceRepaymentError(
      "invalid_promoter_id",
      400,
    )
  }

  await dbConnect()

  const [
    promoter,
    balance,
  ] = await Promise.all([
    User.findOne({
      _id:
        promoterId,
      role:
        "promoter",
    })
      .select(
        "email stripeCustomerId",
      )
      .lean(),

    getPromoterFinancialBalance({
      promoterId,
      currency,
    }),
  ])

  if (!promoter?.email) {
    throw new BalanceRepaymentError(
      "promoter_not_found",
      404,
    )
  }

  if (
    balance.recoveryBalance <=
    0
  ) {
    throw new BalanceRepaymentError(
      "no_outstanding_balance",
      409,
    )
  }

  const now =
    new Date()

  const existingRepayment =
    await BalanceRepayment.findOne({
      promoterId,
      currency,
      amount:
        balance.recoveryBalance,
      status:
        "checkout_created",
      expiresAt: {
        $gt:
          now,
      },
      stripeCheckoutSessionId: {
        $ne:
          null,
      },
    }).sort({
      createdAt: -1,
    })

  if (
    existingRepayment
      ?.stripeCheckoutSessionId
  ) {
    const existingSession =
      await stripe.checkout.sessions.retrieve(
        existingRepayment
          .stripeCheckoutSessionId,
      )

    if (
      existingSession.status ===
        "open" &&
      existingSession.url
    ) {
      return {
        repaymentId:
          existingRepayment._id.toString(),
        checkoutUrl:
          existingSession.url,
        reused:
          true,
      }
    }

    existingRepayment.status =
      "expired"
    await existingRepayment.save()
  }

  const expiresAt =
    new Date(
      now.getTime() +
        30 * 60 * 1000,
    )

  const repayment =
    await BalanceRepayment.create({
      promoterId:
        new Types.ObjectId(
          promoterId,
        ),
      currency,
      amount:
        balance.recoveryBalance,
      status:
        "pending",
      stripeCheckoutSessionId:
        null,
      stripePaymentIntentId:
        null,
      stripeChargeId:
        null,
      stripeBalanceTransactionId:
        null,
      stripeFee:
        null,
      failureReason:
        null,
      paidAt:
        null,
      expiresAt,
    })

  const metadata = {
    checkoutType:
      "balance_repayment",
    repaymentId:
      repayment._id.toString(),
    promoterId,
    currency,
  }

  const repaymentName =
    locale === "pt-BR"
      ? "Pagamento de saldo pendente"
      : locale === "en"
        ? "Outstanding balance repayment"
        : "Pago de saldo pendiente"

  const applicationUrl =
    getApplicationUrl()

  try {
    const checkoutSession =
      await stripe.checkout.sessions.create(
        {
          mode:
            "payment",

          client_reference_id:
            repayment._id.toString(),

          line_items: [
            {
              quantity:
                1,
              price_data: {
                currency:
                  currency.toLowerCase(),
                unit_amount:
                  repayment.amount,
                product_data: {
                  name:
                    repaymentName,
                },
              },
            },
          ],

          customer:
            promoter.stripeCustomerId ??
            undefined,

          customer_email:
            promoter.stripeCustomerId
              ? undefined
              : promoter.email,

          customer_creation:
            promoter.stripeCustomerId
              ? undefined
              : "always",

          locale:
            locale === "en"
              ? "en"
              : locale === "pt-BR"
                ? "pt-BR"
                : "es-419",

          expires_at:
            Math.floor(
              expiresAt.getTime() /
                1000,
            ),

          success_url:
            `${applicationUrl}/dashboard/finance?repayment=success`,

          cancel_url:
            `${applicationUrl}/dashboard/finance?repayment=cancelled`,

          metadata,

          payment_intent_data: {
            metadata,
          },

          submit_type:
            "pay",
        },
        {
          idempotencyKey:
            `balance-repayment-${repayment._id.toString()}`,
        },
      )

    if (
      !checkoutSession.url
    ) {
      throw new Error(
        "checkout_url_missing",
      )
    }

    repayment.status =
      "checkout_created"
    repayment.stripeCheckoutSessionId =
      checkoutSession.id

    await repayment.save()

    return {
      repaymentId:
        repayment._id.toString(),
      checkoutUrl:
        checkoutSession.url,
      reused:
        false,
    }
  } catch (error) {
    repayment.status =
      "failed"
    repayment.failureReason =
      error instanceof Error
        ? error.message
        : "stripe_checkout_failed"

    await repayment.save()

    throw new BalanceRepaymentError(
      "stripe_checkout_failed",
      502,
    )
  }
}