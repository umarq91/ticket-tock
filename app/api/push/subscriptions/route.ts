import {
  Types,
} from "mongoose"
import type {
  NextRequest,
} from "next/server"
import {
  z,
} from "zod"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  dbConnect,
} from "@/lib/dbConnect"
import PushSubscription from "@/models/PushSubscription"

const subscriptionSchema =
  z.object({
    endpoint:
      z.string()
        .url()
        .max(4000),

    expirationTime:
      z.number()
        .nullable()
        .optional(),

    keys:
      z.object({
        p256dh:
          z.string()
            .trim()
            .min(1)
            .max(1000),

        auth:
          z.string()
            .trim()
            .min(1)
            .max(1000),
      }),
  })

const deletionSchema =
  z.object({
    endpoint:
      z.string()
        .url()
        .max(4000),
  })

export async function POST(
  request: NextRequest,
) {
  const session =
    await auth()

  if (
    !session?.user?.id
  ) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  let body: unknown

  try {
    body =
      await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validation =
    subscriptionSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
      validation.error.flatten(),
    )
  }

  await dbConnect()

  const subscription =
    await PushSubscription.findOneAndUpdate(
      {
        endpoint:
          validation.data
            .endpoint,
      },

      {
        $set: {
          userId:
            new Types.ObjectId(
              session.user.id,
            ),

          expirationTime:
            validation.data
              .expirationTime ??
            null,

          keys:
            validation.data
              .keys,

          userAgent:
            request.headers.get(
              "user-agent",
            ),

          active:
            true,

          lastUsedAt:
            new Date(),
        },
      },

      {
        new:
          true,

        upsert:
          true,

        setDefaultsOnInsert:
          true,
      },
    )

  return apiSuccess(
    {
      subscriptionId:
        subscription._id.toString(),

      active:
        subscription.active,
    },
    201,
  )
}

export async function DELETE(
  request: NextRequest,
) {
  const session =
    await auth()

  if (
    !session?.user?.id
  ) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  let body: unknown

  try {
    body =
      await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validation =
    deletionSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
      validation.error.flatten(),
    )
  }

  await dbConnect()

  await PushSubscription.updateOne(
    {
      endpoint:
        validation.data
          .endpoint,

      userId:
        new Types.ObjectId(
          session.user.id,
        ),
    },

    {
      $set: {
        active:
          false,
      },
    },
  )

  return apiSuccess({
    active:
      false,
  })
}