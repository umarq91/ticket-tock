"use client"

import {
  useSession,
} from "next-auth/react"
import {
  useEffect,
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

import {
  useHydrated,
} from "@/lib/client/useHydrated"
import { Toggle } from "@/components/motion"

type NotificationState =
  | "loading"
  | "unsupported"
  | "ios_install_required"
  | "denied"
  | "disabled"
  | "enabled"
  | "error"

function isIos() {
  return /iPhone|iPad|iPod/i.test(
    navigator.userAgent,
  )
}

function isStandalone() {
  return (
    window.matchMedia(
      "(display-mode: standalone)",
    ).matches ||
    Boolean(
      (
        navigator as Navigator & {
          standalone?: boolean
        }
      ).standalone,
    )
  )
}

function decodeVapidKey(
  value: string,
) {
  const padding =
    "=".repeat(
      (
        4 -
        value.length %
        4
      ) %
      4,
    )

  const base64 =
    (
      value +
      padding
    )
      .replace(
        /-/g,
        "+",
      )
      .replace(
        /_/g,
        "/",
      )

  const decoded =
    window.atob(
      base64,
    )

  const bytes =
    new Uint8Array(
      decoded.length,
    )

  for (
    let index = 0;
    index <
    decoded.length;
    index += 1
  ) {
    bytes[index] =
      decoded.charCodeAt(
        index,
      )
  }

  return bytes
}

export function PushNotificationControl() {
  const t =
    useTranslations(
      "PushNotificationControl",
    )
  const ui = useTranslations("UiAccount.notifications")

  const {
    data:
    session,

    status:
    sessionStatus,
  } = useSession()

  const [
    notificationState,
    setNotificationState,
  ] = useState<
    NotificationState
  >("loading")

  const [
    loading,
    setLoading,
  ] = useState(false)

  const hydrated =
    useHydrated()

  // States that follow directly from the session and the browser, worked out
  // during render (previously set in an effect). null means "ask the browser
  // for the push subscription" below. Browser checks wait until hydration,
  // and while the session is loading the current state stays as it is.
  const immediateNotificationState:
    NotificationState | null =
    !hydrated ||
    sessionStatus ===
      "loading"
      ? null
      : !session?.user
        ? "disabled"
        : !(
          "serviceWorker" in
          navigator
        ) ||
          !(
            "PushManager" in
            window
          ) ||
          !(
            "Notification" in
            window
          )
          ? "unsupported"
          : isIos() &&
            !isStandalone()
            ? "ios_install_required"
            : Notification.permission ===
              "denied"
              ? "denied"
              : null

  const shouldInspectSubscription =
    hydrated &&
    sessionStatus !==
      "loading" &&
    immediateNotificationState ===
      null

  const displayedNotificationState =
    immediateNotificationState ??
    notificationState

  useEffect(
    () => {
      if (!shouldInspectSubscription) {
        return
      }

      async function inspectSubscription() {
        try {
          const registration =
            await navigator
              .serviceWorker
              .ready

          const subscription =
            await registration
              .pushManager
              .getSubscription()

          setNotificationState(
            subscription
              ? "enabled"
              : "disabled",
          )
        } catch {
          setNotificationState(
            "error",
          )
        }
      }

      void inspectSubscription()
    },
    [
      session,
      shouldInspectSubscription,
    ],
  )

  async function enableNotifications() {
    if (loading) {
      return
    }

    setLoading(true)

    try {
      const permission =
        await Notification
          .requestPermission()

      if (
        permission !==
        "granted"
      ) {
        setNotificationState(
          permission ===
            "denied"
            ? "denied"
            : "disabled",
        )

        return
      }

      const vapidPublicKey =
        process.env
          .NEXT_PUBLIC_VAPID_PUBLIC_KEY

      if (!vapidPublicKey) {
        throw new Error(
          "VAPID public key is missing.",
        )
      }

      const registration =
        await navigator
          .serviceWorker
          .ready

      let subscription =
        await registration
          .pushManager
          .getSubscription()

      if (!subscription) {
        const applicationServerKey =
          decodeVapidKey(
            vapidPublicKey,
          )

        subscription =
          await registration
            .pushManager
            .subscribe({
              userVisibleOnly:
                true,

              applicationServerKey:
                applicationServerKey
                  .buffer as
                  ArrayBuffer,
            })
      }

      const serialized =
        subscription.toJSON()

      if (
        !serialized.endpoint ||
        !serialized.keys
          ?.p256dh ||
        !serialized.keys
          ?.auth
      ) {
        throw new Error(
          "Push subscription is incomplete.",
        )
      }

      const response =
        await fetch(
          "/api/push/subscriptions",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                endpoint:
                  serialized.endpoint,

                expirationTime:
                  serialized
                    .expirationTime ??
                  null,

                keys: {
                  p256dh:
                    serialized
                      .keys
                      .p256dh,

                  auth:
                    serialized
                      .keys
                      .auth,
                },
              }),
          },
        )

      if (!response.ok) {
        throw new Error(
          "push_subscription_save_failed",
        )
      }

      setNotificationState(
        "enabled",
      )
    } catch (error) {
      console.error(
        "Push notification setup failed:",
        error,
      )

      setNotificationState(
        "error",
      )
    } finally {
      setLoading(false)
    }
  }

  async function disableNotifications() {
    if (loading) {
      return
    }

    setLoading(true)

    try {
      const registration =
        await navigator
          .serviceWorker
          .ready

      const subscription =
        await registration
          .pushManager
          .getSubscription()

      if (subscription) {
        const response =
          await fetch(
            "/api/push/subscriptions",
            {
              method:
                "DELETE",

              headers: {
                "Content-Type":
                  "application/json",
              },

              body:
                JSON.stringify({
                  endpoint:
                    subscription
                      .endpoint,
                }),
            },
          )

        if (!response.ok) {
          throw new Error(
            "push_subscription_removal_failed",
          )
        }

        await subscription
          .unsubscribe()
      }

      setNotificationState(
        "disabled",
      )
    } catch (error) {
      console.error(
        "Push notification removal failed:",
        error,
      )

      setNotificationState(
        "error",
      )
    } finally {
      setLoading(false)
    }
  }

  if (
    sessionStatus ===
      "loading" ||
    !session?.user
  ) {
    return null
  }

  const enabled =
    displayedNotificationState ===
    "enabled"

  // The switch is usable only when the browser lets this device subscribe.
  const switchable =
    [
      "enabled",
      "disabled",
      "error",
    ].includes(
      displayedNotificationState,
    )

  // The switch already says on or off; a chip names the other states.
  const settled =
    displayedNotificationState === "enabled" ||
    displayedNotificationState === "disabled"

  const blocked =
    displayedNotificationState === "denied" ||
    displayedNotificationState === "error"

  return (
    <div id="notifications" className="scroll-mt-28 py-4">
      <Toggle
        checked={enabled}
        disabled={
          loading ||
          !switchable
        }
        onCheckedChange={next => {
          void (next
            ? enableNotifications()
            : disableNotifications())
        }}
        label={<span className="text-base font-bold">{ui("switchLabel")}</span>}
        description={
          <>
            {!settled && (
              <span className="tt-chip my-1.5" data-tone={blocked ? "danger" : "warning"}>
                <span aria-hidden className="tt-dot" />
                {ui(`status.${displayedNotificationState}`)}
              </span>
            )}
            <span className="block max-w-2xl leading-6">
              {t(`states.${displayedNotificationState}`)}
            </span>
          </>
        }
      />
    </div>
  )
}
