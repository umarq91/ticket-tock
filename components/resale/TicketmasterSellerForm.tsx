"use client"

import { EventPrint } from "./EventPrint"

import { useEffect, useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { RESALE_CATEGORIES, type ResaleCategory } from "@/lib/commerce/resaleCategories"
import { fromZonedTime, formatInTimeZone } from "date-fns-tz"
import { ArrowRight, CheckCircle2, EyeOff, LockKeyhole, ScanText } from "lucide-react"
import { HoldToConfirm, ProgressButton, ShowMore, TabPill, type ProgressState } from "@/components/motion"

import { DateTimePicker } from "@/components/ui/DateTimePicker"
import styles from "./EvidenceUpload.module.css"
import { sellerCopy } from "@/components/resale/sellerCopy"
import type { ResaleCountryOption } from "@/components/resale/SellerPayoutSetup"
import { minimumResalePrice, resaleCurrency, resaleTimeZones } from "@/lib/commerce/resaleMarkets"
import { toMajorUnits, toMinorUnits } from "@/lib/pricing/currencyUnits"
import { calculateResaleFees } from "@/lib/commerce/resaleRules"
import { isOtherAppOnSaleWindow } from "@/lib/commerce/otherAppCutoffs"

const listingsEndpoint = "/api/mobile/resale/external-listings"
const MAX_SOURCE_IMAGE_BYTES = 12 * 1024 * 1024
const MAX_EVIDENCE_BYTES = 1024 * 1024
const EVIDENCE_TYPES = ["image/jpeg", "image/png", "image/webp"]

const inputClass = "tt-field mt-2 block max-w-full font-normal"
const sectionClass = "min-w-0 border-t border-line pt-6"
const subheading = "tt-display flex items-baseline gap-3 text-2xl leading-tight text-white sm:text-3xl"
const hintClass = "mt-1 block text-xs font-normal leading-5 text-muted"

export type OwnTicketListing = {
  id: string
  status: string
  eventName: string
  category: ResaleCategory
  startsAt: string
  timeZone: string
  ticketLabel: string
  listingPrice: number
  currency: string
  reason: string | null
  expired: boolean
  hidden: boolean
}

// Compress privately inside the browser and discard original image metadata.
// Redaction is a separate seller responsibility: this does not detect barcodes.
async function prepareEvidence(value: FormDataEntryValue | null) {
  if (!(value instanceof File) || !EVIDENCE_TYPES.includes(value.type) ||
    value.size === 0 || value.size > MAX_SOURCE_IMAGE_BYTES) {
    throw new Error("invalid_image")
  }

  const source = URL.createObjectURL(value)
  const image = new Image()

  try {
    image.src = source
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("invalid_image")

    const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d")
    if (!context) throw new Error("invalid_image")

    for (let attempt = 0; attempt < 4; attempt++) {
      const size = scale * Math.pow(0.8, attempt)
      canvas.width = Math.max(1, Math.round(image.naturalWidth * size))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * size))
      context.fillStyle = "#fff"
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)

      const dataUrl = canvas.toDataURL("image/jpeg", 0.88 - 0.08 * attempt)
      const encoded = dataUrl.split(",")[1] ?? ""
      if (encoded && encoded.length <= Math.floor(MAX_EVIDENCE_BYTES / 3) * 4) {
        return dataUrl
      }
    }
    throw new Error("invalid_image")
  } catch {
    throw new Error("invalid_image")
  } finally {
    URL.revokeObjectURL(source)
  }
}

// Minor units, as stored.
function money(amount: number, locale: string, currency: string) {
  return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code" })
    .format(toMajorUnits(amount, currency))
}

// "85.50" typed by the seller to minor units; NaN when it isn't a price in
// this currency (such as pesos with decimals).
function parsePrice(value: unknown, currency: string) {
  const text = String(value ?? "").trim()
  const valid = /^\d{1,7}(\.\d{1,2})?$/
  return valid.test(text) ? toMinorUnits(Number(text), currency) : Number.NaN
}

export function TicketmasterSellerForm({ locale, countries, preview = false }: {
  locale: string
  // Event countries this seller can be paid for.
  countries: ResaleCountryOption[]
  preview?: boolean
}) {
  const t = sellerCopy(locale)
  const categoryName = useTranslations("NightBoard.categories")
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const [price, setPrice] = useState("")
  const ui = useTranslations("UiSelling")
  // Which of the three steps currently pass the browser's own validation.
  const fieldsets = useRef<(HTMLFieldSetElement | null)[]>([])
  const [done, setDone] = useState([false, false, false])
  const [phase, setPhase] = useState<"images" | "upload">("images")
  const [flash, setFlash] = useState<"success" | "error" | null>(null)
  useEffect(() => {
    if (!flash) return
    const timer = setTimeout(() => setFlash(null), 1800)
    return () => clearTimeout(timer)
  }, [flash])
  function checkSteps() {
    if (preview) return
    const next = fieldsets.current.map(fieldset =>
      Boolean(fieldset && [...fieldset.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")].every(field => field.checkValidity())))
    setDone(previous => previous.every((value, index) => value === next[index]) ? previous : next)
  }
  // Mexico only for now: country picker hidden.
  // const [chosenCountry, setCountry] = useState("")
  // The choice can disappear when the payout set-up changes.
  // const country = countries.some(({ code }) => code === chosenCountry) ? chosenCountry : countries[0].code
  const country = countries[0].code
  const currency = resaleCurrency(country) ?? "USD"
  const timeZones = resaleTimeZones(country)
  const [timeZone, setTimeZone] = useState(timeZones[0])
  const [openedAt] = useState(() => new Date())
  const earliest = formatInTimeZone(openedAt, timeZone, "yyyy-MM-dd'T'HH:mm")
  const reviewUi = useTranslations("UiDashboard.listingReview")
  const listingAmount = parsePrice(price, currency) || 0
  const fees = calculateResaleFees(listingAmount)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || preview) return
    const form = event.currentTarget
    const body = new FormData(form)
    setError("")
    setSuccess(false)

    const acquisitionPrice = parsePrice(body.get("acquisitionPrice"), currency)
    const listingPrice = parsePrice(body.get("listingPrice"), currency)
    if (!(acquisitionPrice >= listingPrice)) {
      setError(t.invalidPrice)
      setFlash("error")
      return
    }
    if (listingPrice < minimumResalePrice(currency)) {
      setError(t.priceTooLow.replace("{min}", money(minimumResalePrice(currency), locale, currency)))
      setFlash("error")
      return
    }

    const timeZone = String(body.get("timeZone") ?? timeZones[0])
    const dateInput = String(body.get("startsAt") ?? "")
    const startsAt = fromZonedTime(dateInput, timeZone)
    if (!Number.isFinite(startsAt.getTime()) ||
      formatInTimeZone(startsAt, timeZone, "yyyy-MM-dd'T'HH:mm") !== dateInput ||
      !isOtherAppOnSaleWindow("platform_transfer", startsAt, new Date())) {
      setError(t.invalidTime)
      setFlash("error")
      return
    }

    setPhase("images")
    setBusy(true)

    try {
      const [ticketScreenshot, purchaseEvidence] = await Promise.all([
        prepareEvidence(body.get("ticketScreenshot")),
        prepareEvidence(body.get("purchaseEvidence")),
      ])
      setPhase("upload")
      const result = await fetch(listingsEndpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: "ticketmaster",
          deliveryMethod: "platform_transfer",
          transferEligible: body.get("transferEligible") === "on",
          sellerOwnsTicket: body.get("sellerOwnsTicket") === "on",
          nameLockedToBuyer: body.get("restrictions") !== "on",
          isFootballMatch: body.get("restrictions") !== "on",
          event: {
            category: body.get("category"),
            name: String(body.get("eventName") ?? "").trim(),
            city: String(body.get("city") ?? "").trim(),
            venueName: String(body.get("venueName") ?? "").trim(),
            countryCode: country,
            startsAt: startsAt.toISOString(),
            timeZone,
          },
          ticketLabel: String(body.get("ticketLabel") ?? "").trim(),
          platformOrderReference: String(body.get("orderReference") ?? "").trim(),
          currency,
          acquisitionPrice,
          listingPrice,
          pricingStrategy: "fixed_price",
          verificationEvidence: { ticketScreenshot, purchaseEvidence },
        }),
      })
      const data = await result.json().catch(() => null)

      if (!result.ok || !data?.success) {
        setError(data?.error === "ticket_already_listed" ? t.duplicate
          : data?.error === "event_too_soon" ? t.invalidTime
          : data?.error === "price_above_amount_paid" || data?.error === "invalid_price" ? t.invalidPrice
          : data?.error === "seller_payout_account_required" ? t.bankRequired : t.error)
        setFlash("error")
        return
      }

      form.reset()
      setTimeZone(timeZones[0])
      setPrice("")
      setSuccess(true)
      setFlash("success")
      setDone([false, false, false])
      router.refresh()
    } catch (caught) {
      setError(caught instanceof Error && caught.message === "invalid_image" ? t.invalidImage : t.error)
      setFlash("error")
    } finally {
      setBusy(false)
    }
  }

  const steps = [t.details, ui("steps.ticket"), t.evidence] as const
  const buttonState: ProgressState = busy ? "loading" : flash ?? "idle"

  return (
    <form
      id="sell-form"
      onSubmit={submit}
      onInput={checkSteps}
      onChange={checkSteps}
      className="min-w-0 scroll-mt-28 space-y-9"
    >
      <ol aria-label={ui("steps.label")} className="grid grid-cols-3 gap-2">
        {steps.map((label, index) => (
          <li key={label} className="min-w-0">
            <a href={`#sell-step-${index + 1}`} className="group block min-h-11 rounded-md py-1 focus-visible:outline-2 focus-visible:outline-lime">
              <span aria-hidden className="block h-1 overflow-hidden rounded-full bg-white/10">
                <span
                  className="block h-full origin-left rounded-full bg-lime transition-transform duration-500 ease-out motion-reduce:transition-none"
                  style={{ transform: `scaleX(${done[index] ? 1 : 0})` }}
                />
              </span>
              <span className="mt-2 flex items-center gap-1.5 text-xs font-bold text-white/70 group-hover:text-white">
                {done[index]
                  ? <CheckCircle2 aria-hidden className="size-4 shrink-0 text-lime" />
                  : <span className="tt-mono shrink-0 text-lime">{index + 1}</span>}
                <span className="min-w-0 truncate">{label}</span>
                <span className="sr-only">{done[index] ? ui("steps.complete") : ui("steps.incomplete")}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>

      <fieldset ref={node => { fieldsets.current[0] = node }} id="sell-step-1" disabled={busy || preview} className={sectionClass}>
        <legend className="sr-only">{t.details}</legend>
        <StepHeading number={1} title={t.details} hint={ui("steps.detailsHint")} />
        <div className="mt-6 grid gap-5 sm:grid-cols-2 [&>label]:min-w-0">
          <label className="text-sm font-semibold text-white/90 sm:col-span-2">{t.eventName}
            <input name="eventName" className={inputClass} required minLength={2} maxLength={160} autoComplete="off" />
          </label>
          <label className="text-sm font-semibold text-white/90">{t.category}
            <select name="category" className={inputClass} defaultValue="" required>
              <option value="" disabled>{t.chooseCategory}</option>
              {RESALE_CATEGORIES.map(category => (
                <option key={category} value={category}>{categoryName(category)}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-white/90">{t.venue}
            <input name="venueName" className={inputClass} required minLength={2} maxLength={160} />
          </label>
          <label className="text-sm font-semibold text-white/90">{t.city}
            <input name="city" className={inputClass} required minLength={2} maxLength={80} />
          </label>
          {/* Mexico only for now: country picker hidden.
          <label className={`text-sm font-semibold text-white/90 ${timeZones.length > 1 ? "" : "sm:col-span-2"}`}>{t.country}
            <select value={country} onChange={event => setCountry(event.target.value)} className={inputClass}>
              {countries.map(({ code, name }) => <option key={code} value={code}>{name} ({resaleCurrency(code)})</option>)}
            </select>
          </label> */}
          {timeZones.length > 1 && (
            <label className="text-sm font-semibold text-white/90">{t.timeZone}
              <select key={country} name="timeZone" value={timeZone} onChange={event => setTimeZone(event.target.value)} className={inputClass}>
                {timeZones.map(zone => <option key={zone} value={zone}>{zone.split("/").pop()?.replaceAll("_", " ")}</option>)}
              </select>
            </label>
          )}
          <div className={timeZones.length > 1 ? "sm:col-span-2" : undefined}>
            <DateTimePicker name="startsAt" label={t.eventDate}
              hint={`${ui("form.dateHint")} ${reviewUi("endHint", { zone: timeZone.replaceAll("_", " ") })}`}
              required min={earliest} />
          </div>
        </div>
      </fieldset>

      <fieldset ref={node => { fieldsets.current[1] = node }} id="sell-step-2" disabled={busy || preview} className={sectionClass}>
        <legend className="sr-only">{ui("steps.ticket")}</legend>
        <StepHeading number={2} title={ui("steps.ticket")} />
        <div className="mt-6 grid gap-5 sm:grid-cols-2 [&>label]:min-w-0">
          <label className="text-sm font-semibold text-white/90">{t.label}
            <input name="ticketLabel" className={inputClass} required minLength={1} maxLength={120} autoComplete="off" />
            <span className={hintClass}>{t.labelHint}</span>
          </label>
          <label className="text-sm font-semibold text-white/90">{t.reference}
            <input name="orderReference" className={inputClass} required minLength={3} maxLength={80} autoComplete="off" />
            <span className={hintClass}>{t.referenceHint}</span>
          </label>
          <label className="text-sm font-semibold text-white/90">{t.acquired.replace("{currency}", currency)}
            <input type="number" name="acquisitionPrice" className={inputClass} min={1} step={0.01} required inputMode="decimal" />
            <span className={hintClass}>{ui("form.paidHint")}</span>
          </label>
          <label className="text-sm font-semibold text-white/90">{t.price.replace("{currency}", currency)}
            <input type="number" name="listingPrice" className={inputClass} min={1} step={0.01} required inputMode="decimal" value={price} onChange={event => setPrice(event.target.value)} />
            <span className={hintClass}>{ui("form.minPrice", { min: money(minimumResalePrice(currency), locale, currency) })}</span>
          </label>
        </div>

        {/* What the seller receives, next to the asking price. */}
        <dl className="tt-card mt-6 flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between" aria-live="polite">
          <div>
            <dt className="text-sm font-bold text-white">{t.proceeds}</dt>
            <dd className="tt-stat-value mt-1 text-3xl text-lime sm:text-4xl">{money(fees.sellerProceeds, locale, currency)}</dd>
          </div>
          <div className="grid gap-1 text-sm tabular-nums text-muted sm:min-w-56">
            <div className="flex justify-between gap-4"><dt>{ui("form.youAsk")}</dt><dd className="text-white">{money(listingAmount, locale, currency)}</dd></div>
            <div className="flex justify-between gap-4"><dt>{t.fee}</dt><dd className="text-white">−{money(fees.sellerFee, locale, currency)}</dd></div>
          </div>
        </dl>
        <p className="mt-3 text-xs leading-5 text-muted">
          {ui("form.buyerPays", { total: money(fees.buyerTotal, locale, currency) })}
        </p>
      </fieldset>

      <fieldset ref={node => { fieldsets.current[2] = node }} id="sell-step-3" disabled={busy || preview} className={sectionClass}>
        <legend className="sr-only">{t.evidence}</legend>
        <StepHeading number={3} title={t.evidence} />
        <ul className="mt-3 grid gap-2 text-sm leading-6 text-white/85">
          {([["coverRule", EyeOff], ["keepRule", ScanText], ["privateRule", LockKeyhole]] as const).map(([key, Icon]) => (
            <li key={key} className="flex gap-3"><Icon aria-hidden className="mt-1 size-4 shrink-0 text-lime" />{ui(`form.${key}`)}</li>
          ))}
        </ul>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block min-w-0 text-sm font-semibold text-white/90">{t.ticket}
            <input type="file" accept="image/jpeg,image/png,image/webp" name="ticketScreenshot" className={styles.upload} required />
          </label>
          <label className="block min-w-0 text-sm font-semibold text-white/90">{t.proof}
            <input type="file" accept="image/jpeg,image/png,image/webp" name="purchaseEvidence" className={styles.upload} required />
          </label>
        </div>
        <p className="mt-2 text-xs leading-5 text-muted">{t.typeHint}</p>

        <p className="mt-6 text-sm font-bold text-white">{ui("form.checksTitle")}</p>
        <div className="mt-2 divide-y divide-line border-y border-line">
          {([
            ["transferEligible", t.transfer],
            ["sellerOwnsTicket", t.ownership],
            ["restrictions", t.restrictions],
            ["redaction", t.redaction],
          ] as const).map(([name, label]) => (
            <label key={name} className="flex min-h-12 cursor-pointer items-start gap-3 py-3 text-sm leading-6 text-white/90">
              <input type="checkbox" name={name} required className="mt-0.5 size-5 shrink-0 accent-lime" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      {error && <p role="alert" className="tt-handoff border-l-2 border-danger bg-surface p-4 text-sm font-semibold text-white">{error}</p>}
      {success && <p role="status" className="tt-handoff flex items-start gap-2 border-l-2 border-lime bg-surface p-4 text-sm font-semibold text-white"><CheckCircle2 aria-hidden className="size-5 shrink-0 text-lime" />{t.success}</p>}
      <ProgressButton
        type="submit"
        state={buttonState}
        disabled={preview}
        loadingLabel={phase === "images" ? ui("form.preparing") : t.submitting}
        successLabel={ui("form.submitted")}
        errorLabel={ui("form.notSubmitted")}
        className="w-full min-h-14 gap-3 text-lg"
      >
        {t.submit}<ArrowRight aria-hidden className="size-5" />
      </ProgressButton>
    </form>
  )
}

function StepHeading({ number, title, hint }: { number: number, title: string, hint?: string }) {
  return (
    <>
      <h2 className={subheading}><span className="tt-mono text-lg text-lime">{number}</span>{title}</h2>
      {hint && <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{hint}</p>}
    </>
  )
}

// Only for sellers who have listings; the page leaves it out otherwise.
export function OwnTicketListings({ listings, locale }: { listings: OwnTicketListing[], locale: string }) {
  const t = sellerCopy(locale)
  const ui = useTranslations("UiSelling")
  const categoryName = useTranslations("NightBoard.categories")
  const router = useRouter()
  const [categoryFilter, setCategoryFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [busyId, setBusyId] = useState("")
  const [error, setError] = useState("")

  // Holding the button is the confirmation (it replaced a confirm dialog).
  async function withdraw(id: string) {
    if (busyId) return
    setBusyId(id)
    setError("")
    try {
      const response = await fetch(`${listingsEndpoint}/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.success) {
        setError(result?.error === "listing_not_cancellable" ? t.listingUnavailable : t.error)
        return
      }
      router.refresh()
    } catch {
      setError(t.error)
    } finally {
      setBusyId("")
    }
  }

  const tones: Record<string, "lime" | "warning" | "danger" | undefined> = {
    active: "lime", sold: "lime", pending_review: "warning", reserved: "warning", rejected: "danger", removed: "danger",
  }

  // Keep retired and expired tickets out of the "On sale" filter, just as
  // they are excluded from the public market.
  const displayStatus = (listing: OwnTicketListing) =>
    listing.hidden ? "hidden" : listing.expired ? "expired" : listing.status
  const statuses: Record<string, string> = { ...t.statuses, hidden: t.legacyHidden, expired: t.expired }
  const inCategory = listings.filter(listing => !categoryFilter || listing.category === categoryFilter)
  // On sale or waiting first, then sold, then the ones that are over.
  const rank = (listing: OwnTicketListing) => {
    const status = displayStatus(listing)
    return ["active", "pending_review", "reserved"].includes(status) ? 0 : status === "sold" ? 1 : 2
  }
  const visible = inCategory.filter(listing => !statusFilter || displayStatus(listing) === statusFilter)
    .sort((a, b) => rank(a) - rank(b))
  // Only offer the statuses this seller actually has, with counts.
  const present = Object.keys(statuses).filter(key => listings.some(listing => displayStatus(listing) === key))
  const categories = RESALE_CATEGORIES.filter(category => listings.some(listing => listing.category === category))

  return (
    <section id="my-listings" className="min-w-0 scroll-mt-32">
      <h2 className={subheading}>
        {t.myListings}
        <span aria-live="polite" className="tt-mono ml-auto text-base text-lime">
          {visible.length < listings.length && `${visible.length} / `}{listings.length}
        </span>
      </h2>

      {/* Filters only once the list is longer than what shows at first. */}
      {listings.length > 4 && present.length > 1 && (
        <div className="-mx-1 mt-4 overflow-x-auto px-1 pb-1">
          <TabPill
            size="sm"
            label={t.allStatuses}
            value={statusFilter || "all"}
            onChange={value => setStatusFilter(value === "all" ? "" : value)}
            items={[
              { value: "all", label: ui("listings.all"), count: inCategory.length },
              ...present.map(key => ({ value: key, label: statuses[key], count: inCategory.filter(listing => displayStatus(listing) === key).length })),
            ]}
          />
        </div>
      )}
      {listings.length > 4 && categories.length > 1 && (
        <select className="tt-field mt-3" aria-label={t.allCategories} value={categoryFilter}
          onChange={event => setCategoryFilter(event.target.value)}>
          <option value="">{t.allCategories}</option>
          {categories.map(category => (
            <option key={category} value={category}>{categoryName(category)}</option>
          ))}
        </select>
      )}
      {(categoryFilter || statusFilter) && (
        <button type="button" className="mt-1 min-h-11 text-sm font-semibold text-lime hover:underline"
          onClick={() => { setCategoryFilter(""); setStatusFilter("") }}>
          {t.clearFilters}
        </button>
      )}
      {error && <p role="alert" className="tt-handoff mt-3 border-l-2 border-danger bg-surface p-3 text-sm font-semibold text-white">{error}</p>}

      {!visible.length ? (
        <p className="mt-4 text-sm text-muted">{t.noMatches}</p>
      ) : (
        <ShowMore
          as="ul"
          limit={4}
          className="mt-4 grid gap-3 [overflow-wrap:anywhere]"
          moreLabel={count => ui("listings.showMore", { count })}
        >
          {visible.map(listing => {
            const status = displayStatus(listing)
            const withdrawable = ["pending_review", "active"].includes(listing.status)
            return (
              <li key={listing.id} className="tt-card p-4">
                <div className="flex items-start gap-3">
                  <EventPrint title={listing.eventName} startsAt={listing.startsAt} className="size-12 shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold leading-tight text-white">{listing.eventName}</p>
                    <p className="mt-1 text-xs leading-5 text-muted">
                      {new Intl.DateTimeFormat(locale, { timeZone: listing.timeZone, dateStyle: "medium", timeStyle: "short" }).format(new Date(listing.startsAt))}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="tt-chip" data-tone={tones[status]}>
                    <span aria-hidden className="tt-dot" data-live={status === "active" || undefined} />
                    {statuses[status] ?? listing.status}
                  </span>
                  <span className="tt-stat-value text-lg text-white">{money(listing.listingPrice, locale, listing.currency)}</span>
                </div>
                <p className="mt-2 text-xs leading-5 text-muted">{categoryName(listing.category)} · {listing.ticketLabel}</p>
                {listing.status === "pending_review" && <p className="mt-2 text-xs leading-5 text-white/85">{ui("listings.pendingHint")}</p>}
                {["rejected", "removed"].includes(listing.status) && (listing.reason || listing.status === "rejected") && <div className="mt-3 border-l-2 border-danger pl-3 text-xs leading-5 text-white/85">{listing.reason && <p>{listing.reason}</p>}{listing.status === "rejected" && t.rejectedHint}</div>}
                {listing.status === "sold" && (
                  <Link href="/resale/other-app-tickets?role=seller" className="tt-secondary mt-3 w-full">{ui("listings.seeSale")}</Link>
                )}
                {withdrawable && (
                  <HoldToConfirm
                    onConfirm={() => void withdraw(listing.id)}
                    disabled={!!busyId}
                    holdingLabel={ui("listings.keepHolding")}
                    doneLabel={t.withdrawing}
                    className="mt-3 w-full"
                  >
                    {busyId === listing.id ? t.withdrawing : ui("listings.holdToWithdraw")}
                  </HoldToConfirm>
                )}
              </li>
            )
          })}
        </ShowMore>
      )}
    </section>
  )
}
