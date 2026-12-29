import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  sendPushNotification,
} from "@/lib/notifications/sendPushNotification"

export async function POST() {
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

  try {
    const result =
      await sendPushNotification({
        userId:
          session.user.id,

        title:
          "Ticket-Tock notifications are ready",

        body:
          "You will now receive important ticket, resale and payout updates.",

        url:
          "/tickets",

        tag:
          "push-test",

        openLabel:
          "View tickets",

        closeLabel:
          "Close",
      })

    return apiSuccess(
      result,
    )
  } catch (error) {
    console.error(
      "Push test failed:",
      error,
    )

    return apiError(
      "push_test_failed",
      500,
    )
  }
}