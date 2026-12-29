import {
  Types,
} from "mongoose"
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
  getPlatformFeeDefaults,
} from "@/lib/commerce/getPlatformFeeDefaults"
import {
  dbConnect,
} from "@/lib/dbConnect"
import PlatformSettings, {
  PLATFORM_SETTINGS_KEY,
} from "@/models/PlatformSettings"

const updatePlatformFeesSchema =
  z.object({
    customerServiceFeeRateBps:
      z.number()
        .int()
        .min(0)
        .max(10000),

    platformCommissionRateBps:
      z.number()
        .int()
        .min(0)
        .max(10000),
  })

async function requireAdmin() {
  const session =
    await auth()

  if (!session?.user?.id) {
    return {
      error: apiError(
        "authentication_required",
        401,
      ),
      session: null,
    }
  }

  if (
    session.user.role !==
    "admin"
  ) {
    return {
      error: apiError(
        "access_denied",
        403,
      ),
      session: null,
    }
  }

  return {
    error: null,
    session,
  }
}

export async function GET() {
  const {
    error,
  } = await requireAdmin()

  if (error) {
    return error
  }

  const feeDefaults =
    await getPlatformFeeDefaults()

  return apiSuccess({
    fees: feeDefaults,
  })
}

export async function PATCH(
  request: Request,
) {
  const {
    error,
    session,
  } = await requireAdmin()

  if (error || !session) {
    return error
  }

  let requestBody: unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validationResult =
    updatePlatformFeesSchema.safeParse(
      requestBody,
    )

  if (
    !validationResult.success
  ) {
    return apiError(
      "invalid_fee_settings",
      422,
      validationResult.error.flatten(),
    )
  }

  await dbConnect()

  const settings =
    await PlatformSettings.findOneAndUpdate(
      {
        key:
          PLATFORM_SETTINGS_KEY,
      },

      {
        $set: {
          customerServiceFeeRateBps:
            validationResult.data
              .customerServiceFeeRateBps,

          platformCommissionRateBps:
            validationResult.data
              .platformCommissionRateBps,

          updatedBy:
            new Types.ObjectId(
              session.user.id,
            ),
        },

        $setOnInsert: {
          key:
            PLATFORM_SETTINGS_KEY,
        },
      },

      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert:
          true,
      },
    ).lean()

  if (!settings) {
    return apiError(
      "fee_settings_update_failed",
      500,
    )
  }

  return apiSuccess({
    fees: {
      customerServiceFeeRateBps:
        settings
          .customerServiceFeeRateBps,

      platformCommissionRateBps:
        settings
          .platformCommissionRateBps,

      updatedAt:
        settings.updatedAt,
    },
  })
}