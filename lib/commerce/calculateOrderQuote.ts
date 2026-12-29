interface CalculateOrderQuoteParams {
  unitPrice: number
  originalUnitPrice: number
  quantity: number

  customerServiceFeeRateBps:
    number

  platformCommissionRateBps:
    number
}

function validateRate(
  value: number,
  errorCode: string,
) {
  if (
    !Number.isInteger(
      value,
    ) ||
    value < 0 ||
    value > 10000
  ) {
    throw new Error(
      errorCode,
    )
  }
}

export function calculateOrderQuote({
  unitPrice,
  originalUnitPrice,
  quantity,
  customerServiceFeeRateBps,
  platformCommissionRateBps,
}: CalculateOrderQuoteParams) {
  validateRate(
    customerServiceFeeRateBps,
    "invalid_customer_service_fee_rate",
  )

  validateRate(
    platformCommissionRateBps,
    "invalid_platform_commission_rate",
  )

  const subtotal =
    unitPrice *
    quantity

  const originalSubtotal =
    originalUnitPrice *
    quantity

  const discountTotal =
    Math.max(
      0,
      originalSubtotal -
      subtotal,
    )

  const customerServiceFee =
    Math.round(
      subtotal *
      (
        customerServiceFeeRateBps /
        10000
      ),
    )

  const platformCommission =
    Math.round(
      subtotal *
      (
        platformCommissionRateBps /
        10000
      ),
    )

  const estimatedProcessingFee =
    0

  const taxTotal =
    0

  const total =
    subtotal +
    customerServiceFee +
    taxTotal

  const estimatedProviderNet =
    subtotal -
    platformCommission -
    estimatedProcessingFee -
    taxTotal

  const estimatedPlatformRevenue =
    customerServiceFee +
    platformCommission

  return {
    subtotal,
    originalSubtotal,
    discountTotal,

    customerServiceFeeRateBps,
    customerServiceFee,

    platformCommissionRateBps,
    platformCommission,

    estimatedProcessingFee,
    estimatedProviderNet,
    estimatedPlatformRevenue,

    taxTotal,
    total,
  }
}