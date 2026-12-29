self.addEventListener(
  "install",
  () => {
    self.skipWaiting()
  },
)

self.addEventListener(
  "activate",
  (event) => {
    event.waitUntil(
      self.clients.claim(),
    )
  },
)

function getSafeUrl(
  requestedUrl,
) {
  try {
    const url =
      new URL(
        requestedUrl || "/",
        self.location.origin,
      )

    if (
      url.origin !==
      self.location.origin
    ) {
      return "/"
    }

    return (
      url.pathname +
      url.search +
      url.hash
    )
  } catch {
    return "/"
  }
}

// Open pages check their in-app notifications at once, instead of at the next
// regular check (components/notifications/inboxClient.ts).
async function refreshOpenPages() {
  const pages =
    await self.clients
      .matchAll({
        type:
          "window",

        includeUncontrolled:
          true,
      })

  for (
    const page of
    pages
  ) {
    page.postMessage({
      type:
        "tt:notifications",
    })
  }
}

self.addEventListener(
  "push",
  (event) => {
    let payload = {}

    try {
      payload =
        event.data
          ? event.data.json()
          : {}
    } catch {
      payload = {
        body:
          event.data
            ?.text() ??
          "",
      }
    }

    const title =
      payload.title ||
      "Ticket-Tock"

    const options = {
      body:
        payload.body ||
        "",

      icon:
        "/icons/tickettock-192.png",

      badge:
        "/icons/tickettock-192.png",

      tag:
        payload.tag ||
        undefined,

      renotify:
        Boolean(
          payload.renotify,
        ),

      requireInteraction:
        Boolean(
          payload.requireInteraction,
        ),

      data: {
        url:
          getSafeUrl(
            payload.url,
          ),
      },

      actions: [
        {
          action:
            "open",

          title:
            payload.openLabel ||
            "Open",
        },
        {
          action:
            "close",

          title:
            payload.closeLabel ||
            "Close",
        },
      ],
    }

    event.waitUntil(
      self.registration
        .showNotification(
          title,
          options,
        )
        .finally(
          refreshOpenPages,
        ),
    )
  },
)

self.addEventListener(
  "notificationclick",
  (event) => {
    event.notification.close()

    if (
      event.action ===
      "close"
    ) {
      return
    }

    const targetUrl =
      getSafeUrl(
        event.notification
          .data?.url,
      )

    event.waitUntil(
      self.clients
        .matchAll({
          type:
            "window",

          includeUncontrolled:
            true,
        })
        .then(
          async (
            clientList,
          ) => {
            for (
              const client of
              clientList
            ) {
              const clientUrl =
                new URL(
                  client.url,
                )

              if (
                clientUrl.origin ===
                self.location.origin
              ) {
                if (
                  "navigate" in
                  client
                ) {
                  await client.navigate(
                    targetUrl,
                  )
                }

                return client.focus()
              }
            }

            return self.clients.openWindow(
              targetUrl,
            )
          },
        ),
    )
  },
)