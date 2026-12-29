import {
  Types,
} from "mongoose"

import {
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  dbConnect,
} from "@/lib/dbConnect"

import NativePushToken from "@/models/NativePushToken"

export const runtime =
  "nodejs"

export const dynamic =
  "force-dynamic"

const expoPushTokenSchema =
  z.string()
    .trim()
    .min(1)
    .max(500)
    .regex(
      /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/,
    )

const registrationSchema =
  z.object({
    expoPushToken:
      expoPushTokenSchema,

    platform:
      z.enum([
        "ios",
        "android",
      ]),

    projectId:
      z.string()
        .trim()
        .min(1)
        .max(200),

    deviceName:
      z.string()
        .trim()
        .max(200)
        .nullable()
        .optional(),
  })

const deletionSchema =
  z.object({
    expoPushToken:
      expoPushTokenSchema,
  })

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request:
    Request,
) {
  const user =
    await requireMobileUser(
      request,
    )

  if (!user) {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "authentication_required",
        },
      },
      {
        status:
          401,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  let body:
    unknown

  try {
    body =
      await request.json()
  } catch {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "invalid_json",
        },
      },
      {
        status:
          400,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  const validation =
    registrationSchema.safeParse(
      body,
    )

  if (
    !validation.success
  ) {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "validation_failed",
        },
      },
      {
        status:
          422,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  await dbConnect()

  const token =
    await NativePushToken.findOneAndUpdate(
      {
        expoPushToken:
          validation.data
            .expoPushToken,
      },
      {
        $set: {
          userId:
            new Types.ObjectId(
              user.id,
            ),

          platform:
            validation.data
              .platform,

          projectId:
            validation.data
              .projectId,

          deviceName:
            validation.data
              .deviceName ??
            null,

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

  return NextResponse.json(
    {
      ok:
        true,

      token: {
        id:
          token._id.toString(),

        active:
          token.active,
      },
    },
    {
      status:
        201,

      headers:
        mobileCorsHeaders,
    },
  )
}

export async function DELETE(
  request:
    Request,
) {
  const user =
    await requireMobileUser(
      request,
    )

  if (!user) {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "authentication_required",
        },
      },
      {
        status:
          401,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  let body:
    unknown

  try {
    body =
      await request.json()
  } catch {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "invalid_json",
        },
      },
      {
        status:
          400,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  const validation =
    deletionSchema.safeParse(
      body,
    )

  if (
    !validation.success
  ) {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "validation_failed",
        },
      },
      {
        status:
          422,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  await dbConnect()

  await NativePushToken.updateOne(
    {
      expoPushToken:
        validation.data
          .expoPushToken,

      userId:
        new Types.ObjectId(
          user.id,
        ),
    },
    {
      $set: {
        active:
          false,
      },
    },
  )

  return NextResponse.json(
    {
      ok:
        true,

      active:
        false,
    },
    {
      status:
        200,

      headers:
        mobileCorsHeaders,
    },
  )
}