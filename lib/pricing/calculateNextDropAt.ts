// lib/pricing/calculateNextDropAt.ts

interface CalculateNextDropAtParams {
  from: Date
  intervalMinutes: number
  endAt: Date
}

export function calculateNextDropAt({
  from,
  intervalMinutes,
  endAt,
}: CalculateNextDropAtParams) {
  const nextDropAt =
    new Date(
      from.getTime() +
        intervalMinutes *
          60 *
          1000,
    )

  if (
    nextDropAt >
    endAt
  ) {
    return null
  }

  return nextDropAt
}