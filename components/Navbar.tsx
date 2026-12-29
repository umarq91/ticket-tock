// components/Navbar.tsx

"use client"

import Form from "next/form"
import { TicketTockWordmark } from "@/components/TicketTockWordmark"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { EXTERNAL_RESALE_ENABLED, PRIMARY_TICKETING_ENABLED, RESALE_ENABLED } from "@/lib/features"
import {
  BadgeCheck,
  Bell,
  Gift,
  Banknote,
  CalendarCheck,
  ChevronDown,
  CircleDollarSign,
  CalendarDays,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  LoaderCircle,
  LogOut,
  MapPin,
  Menu,
  Plus,
  RotateCcw,
  ScanLine,
  ShoppingBag,
  Ticket,
  UserRound,
  Users,
  X,
} from "lucide-react"
import { TOCKMISSION_ENABLED } from "@/lib/features"
import {
  signOut,
  useSession,
} from "next-auth/react"
import {
  useEffect,
  useRef,
  useState,
  Suspense,
} from "react"
import {
  useTranslations,
} from "next-intl"

import {
  LanguageSwitcher,
} from "@/components/LanguageSwitcher"
import {
  Magnetic,
  MenuButton,
  MenuLabel,
  MenuLink,
  MenuSeparator,
  OriginMenu,
  SearchExpand,
  TabPill,
} from "@/components/motion"
import { GetAppButton } from "@/components/home/GetAppButton"
import { NotificationBell } from "@/components/notifications/NotificationBell"
import {
  useUserLocation,
} from "@/components/location/LocationProvider"
import {
  CityPicker,
} from "@/components/location/CityPicker"

export function Navbar() {
  return (
    <Suspense fallback={<SiteHeader query="" />}>
      <HeaderWithQuery />
    </Suspense>
  )
}

function HeaderWithQuery() {
  const params = useSearchParams()
  return <SiteHeader query={params.toString()} />
}

function SiteHeader({ query }: { query: string }) {
  const router = useRouter()
  const params = new URLSearchParams(query)
  const locationSearch = query ? `?${query}` : ""
  const t =
    useTranslations(
      "Navigation",
    )

  const mvp = useTranslations("ResaleMvp")
  const ui = useTranslations("UiShell.nav")
  const notices = useTranslations("NotificationsUi")

  const {
    data: session,
    status,
  } = useSession()

  const pathname =
    usePathname() ?? ""

  const {
    location,
    locationLabel,
    loading:
    locationLoading,
    detecting:
    locationDetecting,
    error:
    locationError,
  } = useUserLocation()

  // Wraps the account/navigation menu, so the city picker can hand focus
  // back to the menu trigger when it is opened from inside the menu.
  const menuWrapRef = useRef<HTMLDivElement>(null)

  // Preserve the current search and filters through sign-in.
  const authReturnTarget =
    pathname === "/signin" ||
    pathname === "/signup"
      ? params.get("callbackUrl")
      : pathname &&
        (pathname !== "/" || locationSearch) &&
        !pathname.startsWith("/forgot-password") &&
        !pathname.startsWith("/reset-password") &&
        !pathname.startsWith("/verify-email")
        ? `${pathname}${locationSearch}`
        : null

  // Only this site's own paths (the pages check again).
  const authReturnQuery =
    authReturnTarget &&
    authReturnTarget.startsWith("/") &&
    !authReturnTarget.startsWith("//")
      ? `?callbackUrl=${encodeURIComponent(authReturnTarget)}`
      : ""

  const role =
    session?.user?.role

  // Customers who work on someone's team (Cantina item 6) get "Team
  // dashboard" instead of "My tickets" as their main link.
  const [
    teamCheck,
    setTeamCheck,
  ] = useState<{
    userId: string
    memberOfTeam: boolean
  } | null>(null)

  const userId =
    session?.user?.id

  const memberOfTeam =
    role === "customer" &&
    Boolean(userId) &&
    teamCheck?.userId === userId &&
    teamCheck?.memberOfTeam === true

  useEffect(() => {
    if (
      !PRIMARY_TICKETING_ENABLED ||
      !userId ||
      role !== "customer"
    ) {
      return
    }

    let cancelled = false

    fetch("/api/team/select", {
      cache: "no-store",
    })
      .then((response) =>
        response.ok
          ? response.json()
          : null,
      )
      .then((result) => {
        if (!cancelled) {
          setTeamCheck({
            userId,
            memberOfTeam:
              result?.data?.memberOfTeam === true,
          })
        }
      })
      .catch(() => {
        // No team link; the dashboard still works.
      })

    return () => {
      cancelled = true
    }
  }, [userId, role, pathname])

  const userInitial =
    session?.user?.name
      ?.charAt(0)
      .toUpperCase() ??
    "U"

  const roleNavigation =
    !PRIMARY_TICKETING_ENABLED ? (
      role === "admin" ? [
        { href: "/dashboard/admin/resale-verification", label: mvp("verification"), icon: BadgeCheck },
        { href: "/dashboard/admin/tocktrade", label: mvp("transactions"), icon: ShoppingBag },
        { href: "/dashboard/admin/resale-claims", label: mvp("claims"), icon: RotateCcw },
        { href: "/dashboard/support", label: t("supportQueue"), icon: LifeBuoy },
      ] : role === "rep" ? [
        { href: "/dashboard/support", label: t("supportQueue"), icon: LifeBuoy },
      ] : [
        ...(EXTERNAL_RESALE_ENABLED ? [
          { href: "/resale/other-app-tickets", label: mvp("orders"), icon: Ticket },
          { href: "/resale/sell", label: mvp("sell"), icon: Plus },
        ] : []),
        { href: "/support", label: t("support"), icon: LifeBuoy },
      ]
    ) :
    role === "admin"
      ? [
        {
          href: "/dashboard",
          label: t("dashboard"),
          icon: LayoutDashboard,
        },
        {
          href:
            "/dashboard/events/new",
          label:
            t("createEvent"),
          icon: Plus,
        },
        {
          href:
            "/dashboard/finance",
          label:
            t("financials"),
          icon:
            CircleDollarSign,
        },
        {
          href:
            "/dashboard/admin/promoters",
          label:
            t("adminPromoters"),
          icon: BadgeCheck,
        },
        {
          href:
            "/dashboard/admin/events",
          label:
            t("adminEvents"),
          icon: CalendarCheck,
        },
        {
          href: "/tickets",
          label:
            t("myTickets"),
          icon: Ticket,
        },
        {
          href:
            "/dashboard/admin/refunds",

          label:
            t("adminRefunds"),

          icon:
            RotateCcw,
        },
        {
          href:
            "/dashboard/admin/early-payouts",

          label:
            t(
              "adminEarlyPayouts",
            ),

          icon:
            Banknote,
        },
        {
          href:
            "/dashboard/support",
          label:
            t("supportQueue"),
          icon: LifeBuoy,
        },
      ]
      : role === "rep"
        ? [
          {
            href:
              "/dashboard/support",
            label:
              t("supportQueue"),
            icon: LifeBuoy,
          },
        ]
        : role === "promoter"
          ? [
            {
              href: "/dashboard",
              label:
                t("dashboard"),
              icon:
                LayoutDashboard,
            },
            {
              href:
                "/dashboard/events/new",
              label:
                t("createEvent"),
              icon: Plus,
            },
            {
              href:
                "/dashboard/check-in",
              label:
                t("checkIn"),
              icon: ScanLine,
            },
            {
              href:
                "/dashboard/finance",
              label:
                t("financials"),
              icon:
                CircleDollarSign,
            },
            {
              href:
                "/dashboard/payouts",
              label:
                t("payouts"),
              icon: Banknote,
            },
            {
              href: "/tickets",
              label:
                t("myTickets"),
              icon: Ticket,
            },
            {
              href: "/support",
              label:
                t("support"),
              icon: LifeBuoy,
            },
          ]
          : [
            ...(memberOfTeam
              ? [
                {
                  href: "/team/open",
                  label:
                    t("teamDashboard"),
                  icon: Users,
                },
              ]
              : []),
            {
              href: "/dashboard",
              label:
                t("dashboard"),
              icon:
                LayoutDashboard,
            },
            {
              href: "/tickets",
              label:
                t("myTickets"),
              icon: Ticket,
            },
            {
              href: "/support",
              label:
                t("support"),
              icon: LifeBuoy,
            },
          ]

  // TockMission referral program (off unless TOCKMISSION_ENABLED).
  if (
    PRIMARY_TICKETING_ENABLED && TOCKMISSION_ENABLED &&
    role &&
    role !== "rep"
  ) {
    roleNavigation.push({
      href: "/tockmission",
      label:
        t("tockMission"),
      icon: Gift,
    })

    if (role === "admin") {
      roleNavigation.push({
        href:
          "/dashboard/admin/tockmission",
        label:
          t("adminTockMission"),
        icon: Gift,
      })
    }
  }

  const primaryRoleLink =
    !PRIMARY_TICKETING_ENABLED
      ? role === "admin"
        ? { href: "/dashboard/admin/resale-verification", label: mvp("verification") }
        : role === "rep"
          ? { href: "/dashboard/support", label: t("supportQueue") }
          : EXTERNAL_RESALE_ENABLED
            ? { href: "/resale/other-app-tickets", label: t("orders") }
            : { href: "/account", label: mvp("account") }
      :
    role === "admin"
      ? {
        href: "/dashboard",
        label:
          t("adminDashboard"),
      }
      : role === "rep"
        ? {
          href:
            "/dashboard/support",
          label:
            t("supportQueue"),
        }
        : role === "promoter"
          ? {
            href: "/dashboard",
            label:
              t(
                "promoterDashboard",
              ),
          }
          : memberOfTeam
            ? {
              href: "/team/open",
              label:
                t("teamDashboard"),
            }
            : {
              href: "/tickets",
              label:
                t("myTickets"),
            }

  const [cityPickerOpen, setCityPickerOpen] = useState(false)
  const closeCityPicker = () => setCityPickerOpen(false)
  const onMarket = !PRIMARY_TICKETING_ENABLED && (pathname === "/" || pathname === "/resale")
  const canSell = !PRIMARY_TICKETING_ENABLED && EXTERNAL_RESALE_ENABLED
  const city = onMarket ? params.get("city")?.trim().slice(0, 100) || null : null
  const displayCity = city || location?.city
  const cityLabel = displayCity === "Ciudad de México" ? "CDMX" : displayCity || locationLabel
  const search = onMarket ? params.get("q")?.trim().slice(0, 100) ?? "" : ""
  const filter = onMarket ? params.get("filter") : null

  function openCityPicker() {
    const wrap = menuWrapRef.current
    if (wrap?.contains(document.activeElement)) {
      wrap.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")?.focus()
    }
    setCityPickerOpen(true)
  }

  function applyCity(selected: string | null) {
    closeCityPicker()
    if (!onMarket || !selected) return
    const next = new URLSearchParams({ city: selected })
    if (search) next.set("q", search)
    if (filter) next.set("filter", filter)
    for (const key of ["category", "sort", "budget"]) {
      const value = params.get(key)
      if (value) next.set(key, value)
    }
    const day = params.get("day")
    if (day) next.set("day", day)
    router.push(`/resale?${next}#tickets`)
  }

  const locationButton = (
    <button
      type="button"
      onClick={openCityPicker}
      aria-haspopup="dialog"
      aria-label={`${t("changeCity")}, ${displayCity || locationLabel}`}
      title={locationError ? t(`locationErrors.${locationError}`) : t("changeCity")}
      className="flex h-11 max-w-[30vw] shrink-0 items-center gap-1.5 rounded-md text-xs font-semibold text-white hover:text-lime sm:max-w-40 sm:text-sm lg:max-w-24 xl:max-w-36"
    >
      {locationDetecting || (locationLoading && !city) ? (
        <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" />
      ) : (
        <MapPin aria-hidden="true" className="size-4 shrink-0 max-[430px]:hidden sm:hidden" />
      )}
      <span className="truncate">{cityLabel}</span>
      <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
    </button>
  )
  const publicLinks = PRIMARY_TICKETING_ENABLED ? [
    { href: "/events", label: t("events"), icon: CalendarDays },
    ...(RESALE_ENABLED ? [{ href: "/resale", label: t("resale"), icon: ShoppingBag }] : []),
    ...(!session?.user ? [{ href: "/para-productores", label: t("forPromoters"), icon: Megaphone }] : []),
  ] : [
    { href: "/", label: mvp("market"), icon: ShoppingBag },
    ...(canSell ? [{ href: "/resale/sell", label: t("sellTicket"), icon: Plus }] : []),
  ]
  const links = session?.user ? [
    ...publicLinks,
    ...roleNavigation.filter(item => !publicLinks.some(link => link.href === item.href)),
    { href: "/notifications", label: notices("title"), icon: Bell },
    { href: "/account", label: t("account"), icon: UserRound },
  ] : publicLinks
  // The underline grows from the left on hover and stays under the current page.
  const navLink = "relative inline-flex min-h-11 shrink-0 items-center justify-center text-sm font-semibold text-white transition-colors hover:text-lime aria-[current=page]:text-lime after:absolute after:inset-x-0 after:bottom-1.5 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-lime after:transition-transform after:duration-300 after:ease-[cubic-bezier(.22,1,.36,1)] hover:after:scale-x-100 aria-[current=page]:after:scale-x-100 motion-reduce:after:transition-none"
  const callToAction = "tt-primary min-h-11 shrink-0 px-2 text-xs min-[430px]:px-3 sm:px-4 sm:text-sm"
  const accountLinks = links.filter(link => !publicLinks.some(item => item.href === link.href))
  const menuItem = (href: string, label: string, Icon: typeof Ticket) => href === "/team/open" ? (
    // MenuLink always prefetches; the team link must not. The menu remounts
    // on navigation (key={pathname}), which closes it.
    <Link key={href} href={href} prefetch={false} aria-current={pathname === href ? "page" : undefined} className="tt-menu__item">
      <Icon aria-hidden="true" />
      {label}
    </Link>
  ) : (
    <MenuLink key={href} href={href} current={pathname === href}>
      <Icon aria-hidden="true" />
      {label}
    </MenuLink>
  )

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-background text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-1 px-4 min-[430px]:gap-x-3 sm:gap-x-5 sm:px-6 lg:h-[72px] lg:flex-nowrap lg:px-8 xl:gap-x-7">
        <Link href="/" aria-label={t("homeLabel")} className="group flex h-[60px] shrink-0 items-center">
          <TicketTockWordmark />
        </Link>

        {PRIMARY_TICKETING_ENABLED ? (
          <nav aria-label={ui("browse")} className="hidden flex-1 items-center justify-center lg:flex">
            <TabPill
              label={ui("browse")}
              size="sm"
              value={publicLinks.find(link => pathname === link.href || pathname.startsWith(`${link.href}/`))?.href ?? ""}
              items={publicLinks.map(({ href, label }) => ({ value: href, href, label }))}
            />
          </nav>
        ) : (
          <div className={`order-last w-full min-w-0 items-center gap-3 pb-2 lg:order-none lg:flex lg:flex-1 lg:gap-3 lg:pb-0 xl:gap-6 ${onMarket ? "flex" : "hidden"}`}>
            <MarketSearch params={params} q={search} city={city} filter={filter} />
            {locationButton}
          </div>
        )}

        <div className="ml-auto flex items-center min-[430px]:gap-1.5 sm:gap-3 lg:gap-4 xl:gap-5">
          {PRIMARY_TICKETING_ENABLED && (
            <>
              <div className="hidden xl:block">{locationButton}</div>
              <div className={`max-[380px]:hidden lg:hidden ${session?.user ? "max-sm:[&_span]:hidden" : ""}`}><GetAppButton /></div>
            </>
          )}
          {canSell && (
            <Magnetic className={session?.user ? "max-[359px]:!hidden" : "max-[380px]:!hidden"}>
              <Link href="/resale/sell" aria-current={pathname === "/resale/sell" ? "page" : undefined} className={`${callToAction} min-w-11`}>
                {/* Signed in, phones show only the plus, to leave room for the bell. */}
                <Plus aria-hidden="true" className={session?.user ? "size-5 sm:size-4" : "size-4 max-sm:hidden"} />
                <span className={session?.user ? "max-sm:sr-only" : undefined}>{t("sellTicket")}</span>
              </Link>
            </Magnetic>
          )}
          {status === "loading" ? (
            <div aria-hidden="true" className="hidden h-11 w-24 lg:block" />
          ) : session?.user ? (
            <Link
              href={primaryRoleLink.href}
              prefetch={primaryRoleLink.href === "/team/open" ? false : undefined}
              aria-current={pathname === primaryRoleLink.href ? "page" : undefined}
              className={`${navLink} max-lg:hidden`}
            >
              {primaryRoleLink.label}
            </Link>
          ) : (
            <>
              <div className={canSell || PRIMARY_TICKETING_ENABLED ? "max-sm:hidden" : "max-[380px]:hidden"}>
                <Link href={`/signin${authReturnQuery}`} aria-current={pathname === "/signin" ? "page" : undefined} className={navLink}>
                  {t("signIn")}
                </Link>
              </div>
              {!canSell && (
                <Magnetic className="max-lg:hidden">
                  <Link href={`/signup${authReturnQuery}`} className={callToAction}>
                    {t("signUp")}
                  </Link>
                </Magnetic>
              )}
            </>
          )}
          {/* No arrow on phones, so the header stays on one line. */}
          <div className="max-[479px]:[&>div>button>svg:last-child]:hidden">
            <LanguageSwitcher />
          </div>
          <NotificationBell sheetClassName={onMarket ? "max-sm:max-h-[calc(100dvh-113px)]" : "max-sm:max-h-[calc(100dvh-61px)]"} />
          <div ref={menuWrapRef}>
            <OriginMenu
              key={pathname}
              align="end"
              triggerLabel={t("toggleNavigation")}
              className="max-lg:static"
              triggerClassName="flex size-11 items-center justify-center rounded-md transition-colors hover:bg-white/10"
              panelClassName={`overflow-y-auto overscroll-contain lg:w-80 lg:max-h-[calc(100dvh-88px)] max-lg:top-full max-lg:right-0 max-lg:left-0 max-lg:!rounded-none max-lg:!border-x-0 max-lg:!p-3 ${onMarket ? "max-lg:max-h-[calc(100dvh-113px)]" : "max-lg:max-h-[calc(100dvh-61px)]"}`}
              trigger={open => open ? (
                <X aria-hidden="true" className="size-5 motion-safe:animate-[tt-menu-in_220ms_ease-out]" />
              ) : session?.user ? (
                <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-md border border-white/30 text-sm font-bold transition-colors hover:border-lime">
                  {userInitial}
                </span>
              ) : <Menu aria-hidden="true" className="size-6" />}
            >
              <nav aria-label={ui("menuTitle")}>
                {!PRIMARY_TICKETING_ENABLED && !onMarket && (
                  <div className="mb-3 lg:hidden">
                    <MarketSearch q="" city={null} filter={null} alwaysOpen />
                  </div>
                )}
                {session?.user && (
                  <div className="mb-1 flex items-center gap-3 border-b border-line px-3 pt-1 pb-3 text-sm">
                    <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-md bg-lime text-base font-black text-black">
                      {userInitial}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{session.user.name}</span>
                      <span className="mt-0.5 block truncate text-muted">{session.user.email}</span>
                      <span className="tt-chip mt-2" data-tone="lime">{t(`roles.${role}`)}</span>
                    </span>
                  </div>
                )}
                {publicLinks.length > 0 && <MenuLabel>{ui("browse")}</MenuLabel>}
                {publicLinks.map(({ href, label, icon }) => menuItem(href, label, icon))}
                {accountLinks.length > 0 && (
                  <>
                    <MenuSeparator />
                    <MenuLabel>{ui("yourAccount")}</MenuLabel>
                    {accountLinks.map(({ href, label, icon }) => menuItem(href, label, icon))}
                  </>
                )}
                {!onMarket && (
                  <div className={PRIMARY_TICKETING_ENABLED ? "xl:hidden" : "lg:hidden"}>
                    <MenuSeparator />
                    <MenuButton
                      onClick={openCityPicker}
                      aria-haspopup="dialog"
                      aria-label={`${t("changeCity")}, ${displayCity || locationLabel}`}
                    >
                      {locationDetecting || (locationLoading && !city)
                        ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />
                        : <MapPin aria-hidden="true" />}
                      <span className="truncate">{cityLabel}</span>
                      <ChevronDown aria-hidden="true" className="ml-auto" />
                    </MenuButton>
                  </div>
                )}
                {session?.user ? (
                  <>
                    <MenuSeparator />
                    <MenuButton
                      onClick={() => void signOut({ callbackUrl: "/" })}
                      className="!text-danger hover:!bg-red-500/10 [&_svg]:!text-danger"
                    >
                      <LogOut aria-hidden="true" />
                      {t("signOut")}
                    </MenuButton>
                  </>
                ) : status !== "loading" && (
                  <div className="mt-2 grid grid-cols-2 items-center gap-2 border-t border-line pt-3">
                    <MenuLink href={`/signin${authReturnQuery}`} className="justify-center">
                      {t("signIn")}
                    </MenuLink>
                    <Link href={`/signup${authReturnQuery}`} className={callToAction}>
                      {t("signUp")}
                    </Link>
                  </div>
                )}
              </nav>
            </OriginMenu>
          </div>
        </div>
      </div>
      <CityPicker open={cityPickerOpen} onClose={closeCityPicker} onSelected={applyCity} />
    </header>
  )
}

// Keep the city and quick filter, but a fresh search leaves a specific event or date.
// The field sits as a search icon and stretches open on focus (or while it holds a query).
function MarketSearch({ params, q, city, filter, alwaysOpen = false }: {
  params?: URLSearchParams
  q: string
  city: string | null
  filter: string | null
  alwaysOpen?: boolean
}) {
  const t = useTranslations("ResalePage.feed")
  return (
    <Form
      action="/resale#tickets"
      role="search"
      className="flex min-w-0 flex-1 items-center"
    >
      {["category", "sort", "budget"].map(key => params?.get(key) && <input key={key} type="hidden" name={key} value={params.get(key) ?? ""} />)}
      {city && <input type="hidden" name="city" value={city} />}
      {filter && filter !== "all" && <input type="hidden" name="filter" value={filter} />}
      <SearchExpand
        key={q}
        name="q"
        defaultValue={q}
        maxLength={100}
        enterKeyHint="search"
        alwaysOpen={alwaysOpen}
        openWidth="100%"
        label={t("searchLabel")}
        placeholder={t("searchLabel")}
      />
    </Form>
  )
}
