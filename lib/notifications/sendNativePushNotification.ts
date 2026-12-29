import "server-only"

import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  withStagingLabel,
} from "@/lib/deployment/environment"

import NativePushToken from "@/models/NativePushToken"

const EXPO_PUSH_URL =
  "https://exp.host/--/api/v2/push/send"

const EXPO_BATCH_SIZE =
  100

interface SendNativePushNotificationParams {
  userId:
    string

  title:
    string

  body:
    string

  url:
    string

  tag?:
    string
}

interface ExpoPushTicket {
  status:
    | "ok"
    | "error"

  id?:
    string

  message?:
    string

  details?: {
    error?:
      string
  }
}

interface ExpoPushResponse {
  data?:
    ExpoPushTicket[]

  errors?:
    unknown[]
}

function splitIntoBatches<
  Value,
>(
  values:
    Value[],

  batchSize:
    number,
) {
  const batches:
    Value[][] =
    []

  for (
    let index = 0;
    index <
      values.length;
    index +=
      batchSize
  ) {
    batches.push(
      values.slice(
        index,
        index +
          batchSize,
      ),
    )
  }

  return batches
}

export async function sendNativePushNotification({
  userId,
  title,
  body,
  url,
  tag,
}: SendNativePushNotificationParams) {
  if (
    !Types.ObjectId.isValid(
      userId,
    )
  ) {
    throw new Error(
      "invalid_native_push_user_id",
    )
  }

  await dbConnect()

  const tokens =
    await NativePushToken.find({
      userId:
        new Types.ObjectId(
          userId,
        ),

      active:
        true,
    })

  if (
    tokens.length ===
    0
  ) {
    return {
      subscriptions:
        0,

      delivered:
        0,

      failed:
        0,
    }
  }

  let delivered =
    0

  let failed =
    0

  const batches =
    splitIntoBatches(
      tokens,
      EXPO_BATCH_SIZE,
    )

  for (
    const batch of
    batches
  ) {
    const messages =
      batch.map(
        token => ({
          to:
            token.expoPushToken,

          // [STAGING] prefix on staging; unchanged on live.
          title:
            withStagingLabel(title),

          body,

          sound:
            "default",

          priority:
            "high",

          channelId:
            "default",

          data: {
            url,

            ...(tag
              ? {
                  tag,
                }
              : {}),
          },
        }),
      )

    try {
      const expoAccessToken =
        process.env
          .EXPO_ACCESS_TOKEN
          ?.trim()

      const response =
        await fetch(
          EXPO_PUSH_URL,
          {
            method:
              "POST",

            headers: {
              Accept:
                "application/json",

              "Accept-Encoding":
                "gzip, deflate",

              "Content-Type":
                "application/json",

              ...(expoAccessToken
                ? {
                    Authorization:
                      `Bearer ${expoAccessToken}`,
                  }
                : {}),
            },

            body:
              JSON.stringify(
                messages,
              ),
          },
        )

      if (!response.ok) {
        const responseText =
          await response
            .text()
            .catch(
              () => "",
            )

        console.error(
          "Expo push request failed:",
          {
            status:
              response.status,

            response:
              responseText,
          },
        )

        failed +=
          batch.length

        continue
      }

      const result =
        (
          await response.json()
        ) as ExpoPushResponse

      const tickets =
        Array.isArray(
          result.data,
        )
          ? result.data
          : []

      for (
        let index = 0;
        index <
          batch.length;
        index += 1
      ) {
        const token =
          batch[index]

        const ticket =
          tickets[index]

        if (
          ticket?.status ===
          "ok"
        ) {
          token.lastUsedAt =
            new Date()

          await token.save()

          delivered +=
            1

          continue
        }

        failed +=
          1

        const expoError =
          ticket?.details
            ?.error

        if (
          expoError ===
          "DeviceNotRegistered"
        ) {
          token.active =
            false

          await token.save()

          continue
        }

        console.error(
          "Native push delivery failed:",
          {
            tokenId:
              token._id
                .toString(),

            error:
              expoError ??
              ticket?.message ??
              "unknown_expo_push_error",
          },
        )
      }
    } catch (error) {
      failed +=
        batch.length

      console.error(
        "Expo push delivery request failed:",
        error,
      )
    }
  }

  return {
    subscriptions:
      tokens.length,

    delivered,

    failed,
  }
}