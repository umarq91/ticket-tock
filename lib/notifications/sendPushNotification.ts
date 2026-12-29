import "server-only"

import {
  Types,
} from "mongoose"
import webPush from "web-push"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  withStagingLabel,
} from "@/lib/deployment/environment"
import PushSubscription from "@/models/PushSubscription"
import {
  sendNativePushNotification,
} from "@/lib/notifications/sendNativePushNotification"

interface SendPushNotificationParams {
  userId: string

  title: string

  body: string

  url: string

  tag?:
  string

  openLabel?:
  string

  closeLabel?:
  string

  requireInteraction?:
  boolean
}

function configureWebPush() {
  const publicKey =
    process.env
      .NEXT_PUBLIC_VAPID_PUBLIC_KEY

  const privateKey =
    process.env
      .VAPID_PRIVATE_KEY

  const subject =
    process.env
      .VAPID_SUBJECT

  if (
    !publicKey ||
    !privateKey ||
    !subject
  ) {
    throw new Error(
      "vapid_configuration_missing",
    )
  }

  webPush.setVapidDetails(
    subject,
    publicKey,
    privateKey,
  )
}

async function sendWebPushNotification({
  userId,
  title,
  body,
  url,
  tag,
  openLabel,
  closeLabel,
  requireInteraction = false,
}: SendPushNotificationParams) {
  if (
    !Types.ObjectId.isValid(
      userId,
    )
  ) {
    throw new Error(
      "invalid_push_user_id",
    )
  }

  configureWebPush()

  await dbConnect()

  const subscriptions =
    await PushSubscription.find({
      userId:
        new Types.ObjectId(
          userId,
        ),

      active:
        true,
    })

  const payload =
    JSON.stringify({
      // [STAGING] prefix on staging; unchanged on live.
      title:
        withStagingLabel(title),
      body,
      url,
      tag,
      openLabel,
      closeLabel,
      requireInteraction,
    })

  let delivered =
    0

  let failed =
    0

  for (
    const subscription of
    subscriptions
  ) {
    try {
      await webPush.sendNotification(
        {
          endpoint:
            subscription.endpoint,

          expirationTime:
            subscription
              .expirationTime,

          keys: {
            p256dh:
              subscription
                .keys.p256dh,

            auth:
              subscription
                .keys.auth,
          },
        },

        payload,
      )

      subscription.lastUsedAt =
        new Date()

      await subscription.save()

      delivered +=
        1
    } catch (error) {
      failed +=
        1

      const statusCode =
        error !== null &&
          typeof error ===
          "object" &&
          "statusCode" in
          error &&
          typeof error.statusCode ===
          "number"
          ? error.statusCode
          : null

      if (
        statusCode ===
        404 ||
        statusCode ===
        410
      ) {
        subscription.active =
          false

        await subscription.save()
      } else {
        console.error(
          "Push delivery failed:",
          {
            subscriptionId:
              subscription
                ._id.toString(),

            error,
          },
        )
      }
    }
  }

  return {
    subscriptions:
      subscriptions.length,

    delivered,

    failed,
  }
}

export async function sendPushNotification(
  params:
    SendPushNotificationParams,
) {
  const [
    web,
    native,
  ] =
    await Promise.all([
      sendWebPushNotification(
        params,
      ),

      sendNativePushNotification({
        userId:
          params.userId,

        title:
          params.title,

        body:
          params.body,

        url:
          params.url,

        tag:
          params.tag,
      }),
    ])

  return {
    subscriptions:
      web.subscriptions +
      native.subscriptions,

    delivered:
      web.delivered +
      native.delivered,

    failed:
      web.failed +
      native.failed,

    web,

    native,
  }
}