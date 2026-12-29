import {
  dbConnect,
} from "@/lib/dbConnect"
import PlatformSettings, {
  PLATFORM_SETTINGS_KEY,
} from "@/models/PlatformSettings"

export const DEFAULT_CUSTOMER_SERVICE_FEE_RATE_BPS =
  1100

export const DEFAULT_PLATFORM_COMMISSION_RATE_BPS =
  0

export interface PlatformFeeDefaults {
  customerServiceFeeRateBps:
    number

  platformCommissionRateBps:
    number
}

export async function getPlatformFeeDefaults():
  Promise<PlatformFeeDefaults> {
  await dbConnect()

  const settings =
    await PlatformSettings.findOneAndUpdate(
      {
        key:
          PLATFORM_SETTINGS_KEY,
      },

      {
        $setOnInsert: {
          key:
            PLATFORM_SETTINGS_KEY,

          customerServiceFeeRateBps:
            DEFAULT_CUSTOMER_SERVICE_FEE_RATE_BPS,

          platformCommissionRateBps:
            DEFAULT_PLATFORM_COMMISSION_RATE_BPS,

          updatedBy: null,
        },
      },

      {
        new: true,
        upsert: true,
        setDefaultsOnInsert:
          true,
      },
    ).lean()

  if (!settings) {
    throw new Error(
      "platform_fee_settings_unavailable",
    )
  }

  return {
    customerServiceFeeRateBps:
      settings
        .customerServiceFeeRateBps,

    platformCommissionRateBps:
      settings
        .platformCommissionRateBps,
  }
}