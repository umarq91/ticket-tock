import {
  z,
} from "zod"

export const eventReviewSchema =
  z.discriminatedUnion(
    "decision",
    [
      z.object({
        decision:
          z.literal(
            "approve",
          ),
      }),

      z.object({
        decision:
          z.literal(
            "reject",
          ),

        reason:
          z.string()
            .trim()
            .min(10)
            .max(2000),
      }),
    ],
  )