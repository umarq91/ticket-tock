const EVENT_PAYOUT_ELIGIBILITY_DAYS =
  5

function addDays(
  date: Date,
  days: number,
) {
  return new Date(
    date.getTime() +
      days *
        24 *
        60 *
        60 *
        1000,
  )
}

export function calculateSettlementEligibility({
  eventEndAt,
}: {
  eventEndAt: Date
}) {
  return addDays(
    eventEndAt,
    EVENT_PAYOUT_ELIGIBILITY_DAYS,
  )
}