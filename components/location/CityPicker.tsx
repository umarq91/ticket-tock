"use client"

// The city picker opened from the location label in the header: "Use my
// current location" at the top, a search box, and popular cities. Typing also
// searches cities anywhere in the world (/api/location/search, Mapbox).

import {
  Check,
  LoaderCircle,
  LocateFixed,
  MapPin,
  Search,
  X,
} from "lucide-react"
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { createPortal } from "react-dom"
import {
  useLocale,
  useTranslations,
} from "next-intl"

import { useUserLocation } from "@/components/location/LocationProvider"
import {
  countryName,
  normalizeCitySearch,
  type PlaceResult,
  searchCities,
} from "@/lib/location/cities"

const SEARCH_DELAY_MS = 250

interface CityPickerProps {
  onClose: () => void
  onSelected: (city: string | null) => void
}

export function CityPicker({ open, ...props }: CityPickerProps & { open: boolean }) {
  if (!open || typeof document === "undefined") return null

  return createPortal(<CityPickerDialog {...props} />, document.body)
}

function CityPickerDialog({ onClose, onSelected }: CityPickerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const t = useTranslations("Location")
  const locale = useLocale()
  const {
    location,
    detecting,
    detectPreciseLocation,
    selectCity,
    selectPlace,
  } = useUserLocation()

  const [query, setQuery] = useState("")
  const [busyCity, setBusyCity] = useState<string | null>(null)
  const [busyPlace, setBusyPlace] = useState<string | null>(null)
  // Worldwide results, with the query they answer (so stale ones aren't shown).
  const [remote, setRemote] = useState<{
    query: string
    places: PlaceResult[]
    failed: boolean
  } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const cities = useMemo(() => searchCities(query, locale), [query, locale])
  const trimmed = query.trim()

  // Search worldwide as the person types.
  useEffect(() => {
    if (trimmed.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/location/search?q=${encodeURIComponent(trimmed)}&lang=${encodeURIComponent(locale)}`,
          { signal: controller.signal },
        )
        const result = response.ok ? await response.json() : null
        setRemote({
          query: trimmed,
          places: Array.isArray(result?.places) ? result.places : [],
          failed: !response.ok,
        })
      } catch {
        if (!controller.signal.aborted) {
          setRemote({ query: trimmed, places: [], failed: true })
        }
      }
    }, SEARCH_DELAY_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [trimmed, locale])

  const searchDone = trimmed.length >= 2 && remote?.query === trimmed
  const searching = trimmed.length >= 2 && !searchDone
  // Leave out places already shown from the popular list.
  const places = searchDone
    ? remote.places.filter(
      (place) =>
        !cities.some(
          (city) =>
            city.countryCode === place.countryCode &&
            normalizeCitySearch(city.name) === normalizeCitySearch(place.name),
        ),
    )
    : []

  // A native modal confines Tab to the picker and restores focus on close.
  useEffect(() => {
    const dialog = dialogRef.current!
    dialog.showModal()
    if (window.matchMedia("(min-width: 640px)").matches) {
      inputRef.current?.focus()
    }
    return () => {
      dialog.close()
    }
  }, [])

  async function chooseCurrentLocation() {
    setMessage(null)
    const saved = await detectPreciseLocation()
    if (!dialogRef.current?.open) return
    if (saved) onSelected(saved.city)
    else setMessage(t("detectFailed"))
  }

  async function pick(cityId: string) {
    setBusyCity(cityId)
    setMessage(null)
    const saved = await selectCity(cityId)
    setBusyCity(null)
    if (!dialogRef.current?.open) return
    if (saved) onSelected(saved.city)
    else setMessage(t("saveFailed"))
  }

  async function choosePlace(place: PlaceResult) {
    setBusyPlace(place.id)
    setMessage(null)
    const saved = await selectPlace(place)
    setBusyPlace(null)
    if (!dialogRef.current?.open) return
    if (saved) onSelected(saved.city)
    else setMessage(t("saveFailed"))
  }

  const isSelected = (name: string, countryCode: string) =>
    location?.source === "saved" &&
    location.city === name &&
    location.countryCode === countryCode

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="city-picker-title"
      onCancel={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
      className="fixed inset-0 mx-auto mt-auto mb-0 w-full max-w-full bg-transparent p-0 text-white backdrop:bg-black/75 sm:my-auto sm:max-w-md"
    >
      <div className="flex h-[88dvh] flex-col rounded-t-md border border-line bg-surface p-5 sm:h-auto sm:max-h-[88dvh] sm:rounded-md">
        <div className="flex items-center justify-between pb-4">
          <h2 id="city-picker-title" className="tt-display text-3xl text-white">
            {t("pickerTitle")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="flex size-11 items-center justify-center rounded-md text-white hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => void chooseCurrentLocation()}
          disabled={detecting}
          aria-busy={detecting}
          className="tt-primary min-h-12 gap-3 px-4 text-left text-sm disabled:cursor-wait"
        >
          {detecting ? (
            <LoaderCircle className="h-5 w-5 shrink-0 animate-spin" />
          ) : (
            <LocateFixed className="h-5 w-5 shrink-0" />
          )}
          <span className="flex-1">{detecting ? t("detecting") : t("useCurrent")}</span>
          {location?.source === "device" && !detecting && <Check className="h-5 w-5" />}
        </button>

        {message && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {message}
          </p>
        )}

        <label className="mt-4 flex min-h-12 items-center gap-3 rounded-md border border-white/25 bg-background px-4 focus-within:border-lime">
          <Search className="h-4 w-4 shrink-0 text-white/60" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setMessage(null)
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return
              event.preventDefault()
              if (cities.length === 1 && places.length === 0) void pick(cities[0].id)
              else if (cities.length === 0 && places.length > 0) void choosePlace(places[0])
            }}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent py-3 text-base text-white placeholder:text-white/50 focus:outline-none"
          />
        </label>

        <div className="-mx-2 mt-2 min-h-0 flex-1 overflow-y-auto">
          {cities.length > 0 && (
            <>
              <SectionLabel>{trimmed ? t("results") : t("popular")}</SectionLabel>
              <ul>
                {cities.map((city) => (
                  <li key={city.id}>
                    <PlaceButton
                      name={city.name}
                      detail={countryName(city.countryCode, locale)}
                      selected={isSelected(city.name, city.countryCode)}
                      busy={busyCity === city.id}
                      disabled={busyCity !== null || busyPlace !== null}
                      onClick={() => void pick(city.id)}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}

          {trimmed.length >= 2 && (
            <>
              <SectionLabel>{t("worldwide")}</SectionLabel>
              {searching ? (
                <p className="flex items-center gap-2 px-3 py-3 text-sm text-white/60">
                  <LoaderCircle className="h-4 w-4 animate-spin text-lime" />
                  {t("searching")}
                </p>
              ) : places.length > 0 ? (
                <ul>
                  {places.map((place) => (
                    <li key={place.id}>
                      <PlaceButton
                        name={place.name}
                        detail={place.description || place.country || ""}
                        selected={isSelected(place.name, place.countryCode ?? "")}
                        busy={busyPlace === place.id}
                        disabled={busyCity !== null || busyPlace !== null}
                        onClick={() => void choosePlace(place)}
                      />
                    </li>
                  ))}
                </ul>
              ) : cities.length === 0 || remote?.failed ? (
                <p className="px-3 py-3 text-sm text-white/70">
                  {remote?.failed ? t("searchFailed") : t("noResults", { query: trimmed })}
                </p>
              ) : null}
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-1 mt-3 px-2 text-xs font-extrabold uppercase tracking-[0.12em] text-white/60">
      {children}
    </p>
  )
}

function PlaceButton({
  name,
  detail,
  selected,
  busy,
  disabled,
  onClick,
}: {
  name: string
  detail: string
  selected: boolean
  busy: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`flex min-h-14 w-full items-center gap-3 rounded-md px-3 text-left hover:bg-white/[0.08] disabled:cursor-wait ${selected ? "bg-lime/[0.12]" : ""}`}
    >
      {busy ? (
        <LoaderCircle className="size-4 shrink-0 text-lime motion-safe:animate-spin" />
      ) : (
        <MapPin className="size-4 shrink-0 text-white/65" />
      )}
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-bold ${selected ? "text-lime" : "text-white"}`}>
          {name}
        </span>
        {detail && <span className="block truncate text-sm text-white/65">{detail}</span>}
      </span>
      {selected && <Check className="h-5 w-5 shrink-0 text-lime" />}
    </button>
  )
}
