// lib/events/countdownDisplay.ts
//
// How a price-drop (or sales-close) countdown is shown, so it stays calm
// until it matters:
//   - more than 2 days away: the date and time ("Wed 9 Dec, 22:07")
//   - 2 days to 1 hour away: hours and minutes ("13h 43m")
//   - the last hour: a live mm:ss count
// Pure, so the web and the tests share it.

export type CountdownStage =
  | "date"
  | "hours"
  | "live"

export const CALM_DATE_FROM_SECONDS =
  2 * 86_400

export const LIVE_UNDER_SECONDS =
  3600

export function countdownStage(
  secondsLeft: number,
): CountdownStage {
  if (secondsLeft > CALM_DATE_FROM_SECONDS) {
    return "date"
  }

  if (secondsLeft >= LIVE_UNDER_SECONDS) {
    return "hours"
  }

  return "live"
}

export function hoursAndMinutes(
  secondsLeft: number,
) {
  const totalMinutes =
    Math.floor(
      Math.max(0, secondsLeft) / 60,
    )

  return {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  }
}

// "07:40" for the last hour.
export function minutesAndSeconds(
  secondsLeft: number,
) {
  const safe =
    Math.max(
      0,
      Math.floor(secondsLeft),
    )

  return [
    Math.floor(safe / 60),
    safe % 60,
  ]
    .map((part) =>
      part
        .toString()
        .padStart(2, "0"),
    )
    .join(":")
}

// How far through the wait for this drop we are, 0 to 1; null when the
// start of the wait is unknown.
export function countdownProgress(
  startedAt: number | null,
  target: number,
  now: number,
) {
  if (
    startedAt === null ||
    !Number.isFinite(startedAt) ||
    target <= startedAt
  ) {
    return null
  }

  return Math.min(
    1,
    Math.max(
      0,
      (now - startedAt) /
        (target - startedAt),
    ),
  )
}
