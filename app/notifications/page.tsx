import type { Metadata } from "next"
import { getLocale, getTranslations } from "next-intl/server"

import { NotificationBoard } from "@/components/notifications/NotificationBoard"
import { Page, PageHeader } from "@/components/ui/Page"
import { currentLocale, defaultLocale, isSupportedLocale } from "@/i18n/config"
import { requireCurrentUser } from "@/lib/auth/requireCurrentUser"
import { listNotifications, NOTIFICATION_VIEWS } from "@/lib/notifications/inbox"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("NotificationsUi")
  return {
    title: t("title"),
    description: t("metadataDescription"),
    robots: { index: false, follow: false },
  }
}

export default async function NotificationsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [user, params, t, requested] = await Promise.all([
    requireCurrentUser(),
    searchParams,
    getTranslations("NotificationsUi"),
    getLocale(),
  ])
  const view = NOTIFICATION_VIEWS.find(name => name === params.view) ?? "all"
  const saved = currentLocale(requested)
  const locale = isSupportedLocale(saved) ? saved : defaultLocale

  // The same sizes the browser asks for (components/notifications/inboxClient.ts).
  const list = (name: typeof view, limit: number) =>
    listNotifications({ userId: user.id, view: name, cursor: null, limit, locale })
  const [todos, other] = await Promise.all([
    list("todo", 50),
    view === "todo" ? null : list(view, 20),
  ])
  const page = other ?? todos

  return (
    <Page>
        <PageHeader title={t("title")} />
        <NotificationBoard
          key={`${view} ${locale}`}
          view={view}
          initial={{ items: page.items, nextCursor: page.nextCursor }}
          counts={page.counts}
          unreadTodo={todos.items.filter(item => !item.read).length}
          renderedAt={new Date().getTime()}
        />
    </Page>
  )
}
