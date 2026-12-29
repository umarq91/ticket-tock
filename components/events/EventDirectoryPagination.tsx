import Link from "next/link"
import {
  ChevronLeft,
  ChevronRight,
} from "lucide-react"
import {
  getTranslations,
} from "next-intl/server"

interface EventDirectoryPaginationProps {
  page: number
  totalPages: number

  searchParams: Record<
    string,
    string | undefined
  >
}

type PaginationItem =
  | number
  | "ellipsis"

function createPaginationItems(
  page: number,
  totalPages: number,
): PaginationItem[] {
  const pages =
    new Set<number>([
      1,
      totalPages,
      page - 2,
      page - 1,
      page,
      page + 1,
      page + 2,
    ])

  const validPages =
    [...pages]
      .filter(
        (value) =>
          value >= 1 &&
          value <=
            totalPages,
      )
      .sort(
        (
          first,
          second,
        ) =>
          first -
          second,
      )

  const items:
    PaginationItem[] = []

  validPages.forEach(
    (
      value,
      index,
    ) => {
      const previous =
        validPages[
          index - 1
        ]

      if (
        previous &&
        value -
          previous >
          1
      ) {
        items.push(
          "ellipsis",
        )
      }

      items.push(
        value,
      )
    },
  )

  return items
}

function createPageUrl(
  searchParams: Record<
    string,
    string | undefined
  >,
  page: number,
) {
  const parameters =
    new URLSearchParams()

  for (
    const [
      key,
      value,
    ] of Object.entries(
      searchParams,
    )
  ) {
    if (
      value &&
      key !== "page"
    ) {
      parameters.set(
        key,
        value,
      )
    }
  }

  if (
    page > 1
  ) {
    parameters.set(
      "page",
      String(page),
    )
  }

  const search =
    parameters.toString()

  return search
    ? `/events?${search}`
    : "/events"
}

export async function EventDirectoryPagination({
  page,
  totalPages,
  searchParams,
}: EventDirectoryPaginationProps) {
  if (
    totalPages <= 1
  ) {
    return null
  }

  const t =
    await getTranslations(
      "EventsDirectory",
    )

  const items =
    createPaginationItems(
      page,
      totalPages,
    )

  return (
    <nav
      aria-label={t(
        "paginationLabel",
      )}
      className="mt-12 flex flex-wrap items-center justify-center gap-2"
    >
      {page > 1 ? (
        <Link
          href={createPageUrl(
            searchParams,
            page - 1,
          )}
          className="inline-flex h-10 items-center gap-1 rounded-full border border-white/10 px-4 text-sm font-semibold text-white/60 transition hover:border-white/25 hover:text-white"
        >
          <ChevronLeft
            aria-hidden="true"
            className="h-4 w-4"
          />

          <span className="hidden sm:inline">
            {t(
              "previousPage",
            )}
          </span>
        </Link>
      ) : (
        <span className="inline-flex h-10 cursor-not-allowed items-center gap-1 rounded-full border border-white/5 px-4 text-sm font-semibold text-white/60">
          <ChevronLeft
            aria-hidden="true"
            className="h-4 w-4"
          />

          <span className="hidden sm:inline">
            {t(
              "previousPage",
            )}
          </span>
        </span>
      )}

      {items.map(
        (
          item,
          index,
        ) =>
          item ===
            "ellipsis" ? (
            <span
              key={`ellipsis-${index}`}
              className="flex h-10 w-8 items-center justify-center text-sm text-white/70"
            >
              …
            </span>
          ) : (
            <Link
              key={
                item
              }
              href={createPageUrl(
                searchParams,
                item,
              )}
              aria-current={
                item === page
                  ? "page"
                  : undefined
              }
              className={
                item === page
                  ? "flex h-10 min-w-10 items-center justify-center rounded-full bg-[#c7ff1a] px-3 text-sm font-bold text-black"
                  : "flex h-10 min-w-10 items-center justify-center rounded-full border border-white/10 px-3 text-sm font-semibold text-white/60 transition hover:border-white/25 hover:text-white"
              }
            >
              {item}
            </Link>
          ),
      )}

      {page <
      totalPages ? (
        <Link
          href={createPageUrl(
            searchParams,
            page + 1,
          )}
          className="inline-flex h-10 items-center gap-1 rounded-full border border-white/10 px-4 text-sm font-semibold text-white/60 transition hover:border-white/25 hover:text-white"
        >
          <span className="hidden sm:inline">
            {t(
              "nextPage",
            )}
          </span>

          <ChevronRight
            aria-hidden="true"
            className="h-4 w-4"
          />
        </Link>
      ) : (
        <span className="inline-flex h-10 cursor-not-allowed items-center gap-1 rounded-full border border-white/5 px-4 text-sm font-semibold text-white/60">
          <span className="hidden sm:inline">
            {t(
              "nextPage",
            )}
          </span>

          <ChevronRight
            aria-hidden="true"
            className="h-4 w-4"
          />
        </span>
      )}
    </nav>
  )
}