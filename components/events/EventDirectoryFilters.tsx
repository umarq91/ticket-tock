"use client"

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react"
import {
  LoaderCircle,
  LocateFixed,
  MapPin,
  Search,
  X,
} from "lucide-react"
import {
  useLocale,
  useTranslations,
} from "next-intl"
import {
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation"

import {
  useUserLocation,
} from "@/components/location/LocationProvider"
import type {
  EventCategory,
} from "@/types/event"
import {
  CategoryFilters,
} from "./CategoryFilters"

interface EventDirectoryFiltersProps {
  initialQuery: string

  initialCategory:
  EventCategory

  initialPlace: string
}

interface LocationSuggestion {
  mapboxId: string
  name: string
  description: string
}

interface LocationResult {
  mapboxId: string
  label: string
  latitude: number
  longitude: number

  countryCode:
  | string
  | null
}

interface SuggestionResponse {
  ok: boolean

  data?: {
    suggestions:
    LocationSuggestion[]
  }
}

interface RetrieveResponse {
  ok: boolean

  data?: {
    location:
    LocationResult
  }
}

export function EventDirectoryFilters({
  initialQuery,
  initialCategory,
  initialPlace,
}: EventDirectoryFiltersProps) {
  const t =
    useTranslations(
      "EventsDirectory",
    )

  const locale =
    useLocale()

  const router =
    useRouter()

  const pathname =
    usePathname()

  const searchParams =
    useSearchParams()

  const {
    location,
    locationLabel,
    loading:
      locationLoading,
    detecting,
    detectPreciseLocation,
  } = useUserLocation()

  const sessionToken =
    useRef(
      crypto.randomUUID(),
    )

  const [
    query,
    setQuery,
  ] =
    useState(
      initialQuery,
    )

  const [
    locationQuery,
    setLocationQuery,
  ] =
    useState(
      initialPlace,
    )

  const [
    suggestions,
    setSuggestions,
  ] =
    useState<
      LocationSuggestion[]
    >([])

  const [
    searchingLocation,
    setSearchingLocation,
  ] =
    useState(false)

  const [
    pendingDeviceLocation,
    setPendingDeviceLocation,
  ] =
    useState(false)

  const [
    locationInputFocused,
    setLocationInputFocused,
  ] =
    useState(false)

  // When the URL's search or place changes (initialQuery / initialPlace),
  // reset the inputs to match. Done during render, React's pattern for
  // "adjust state when a prop changes", instead of in an effect.
  const [
    syncedInitialQuery,
    setSyncedInitialQuery,
  ] =
    useState(
      initialQuery,
    )

  if (
    syncedInitialQuery !==
    initialQuery
  ) {
    setSyncedInitialQuery(
      initialQuery,
    )

    setQuery(
      initialQuery,
    )
  }

  const [
    syncedInitialPlace,
    setSyncedInitialPlace,
  ] =
    useState(
      initialPlace,
    )

  if (
    syncedInitialPlace !==
    initialPlace
  ) {
    setSyncedInitialPlace(
      initialPlace,
    )

    setLocationQuery(
      initialPlace,
    )

    // The input now shows the applied place, which never needs suggestions.
    setSuggestions([])
  }

  // When a requested device location arrives, show it in the input and
  // queue the URL update (applied by the effect further down).
  const [
    deviceLocationToApply,
    setDeviceLocationToApply,
  ] =
    useState<
      Record<string, string | null | undefined> | null
    >(null)

  if (
    pendingDeviceLocation &&
    location?.latitude !==
      null &&
    location?.latitude !==
      undefined &&
    location.longitude !==
      null &&
    location.longitude !==
      undefined
  ) {
    setPendingDeviceLocation(
      false,
    )

    setLocationQuery(
      locationLabel,
    )

    setDeviceLocationToApply({
      place:
        locationLabel,

      lat:
        String(
          location.latitude,
        ),

      lng:
        String(
          location.longitude,
        ),

      country:
        location.countryCode,
    })
  }

  // Suggestions only apply while the place input is focused and holds a new,
  // searchable place. Otherwise they're hidden (and cleared in the handlers
  // below), instead of being cleared in an effect.
  const trimmedLocationQuery =
    locationQuery.trim()

  const suggestionsEnabled =
    locationInputFocused &&
    trimmedLocationQuery.length >=
      2 &&
    trimmedLocationQuery !==
      initialPlace

  const visibleSuggestions =
    suggestionsEnabled
      ? suggestions
      : []

  const updateUrl =
    useCallback(
      (
        updates: Record<
          string,
          | string
          | null
          | undefined
        >,
      ) => {
        const parameters =
          new URLSearchParams(
            searchParams.toString(),
          )

        for (
          const [
            key,
            value,
          ] of Object.entries(
            updates,
          )
        ) {
          if (
            value === null ||
            value === undefined ||
            value === ""
          ) {
            parameters.delete(
              key,
            )
          } else {
            parameters.set(
              key,
              value,
            )
          }
        }

        parameters.delete(
          "page",
        )

        const search =
          parameters.toString()

        router.push(
          search
            ? `${pathname}?${search}`
            : pathname,
        )
      },
      [
        pathname,
        router,
        searchParams,
      ],
    )

  useEffect(() => {
    const trimmedQuery =
      locationQuery.trim()

    if (
      !locationInputFocused ||
      trimmedQuery.length < 2 ||
      trimmedQuery ===
        initialPlace
    ) {
      return
    }

    const controller =
      new AbortController()

    const timeout =
      window.setTimeout(
        async () => {
          setSearchingLocation(
            true,
          )

          try {
            const language =
              locale.startsWith(
                "pt",
              )
                ? "pt"
                : locale.startsWith(
                  "en",
                )
                  ? "en"
                  : "es"

            const response =
              await fetch(
                `/api/mapbox/locations?q=${encodeURIComponent(
                  trimmedQuery,
                )}&language=${language}&sessionToken=${encodeURIComponent(
                  sessionToken.current,
                )}`,
                {
                  signal:
                    controller.signal,
                },
              )

            const result =
              (await response.json()) as
              SuggestionResponse

            if (
              response.ok &&
              result.ok
            ) {
              setSuggestions(
                result.data
                  ?.suggestions ??
                [],
              )
            } else {
              setSuggestions(
                [],
              )
            }
          } catch (error) {
            if (
              error instanceof
                DOMException &&
              error.name ===
                "AbortError"
            ) {
              return
            }

            setSuggestions(
              [],
            )
          } finally {
            setSearchingLocation(
              false,
            )
          }
        },
        450,
      )

    return () => {
      window.clearTimeout(
        timeout,
      )

      controller.abort()
    }
  }, [
    initialPlace,
    locale,
    locationInputFocused,
    locationQuery,
  ])

  async function selectLocation(
    suggestion:
      LocationSuggestion,
  ) {
    setSearchingLocation(
      true,
    )

    setSuggestions([])

    try {
      const language =
        locale.startsWith(
          "pt",
        )
          ? "pt"
          : locale.startsWith(
            "en",
          )
            ? "en"
            : "es"

      const response =
        await fetch(
          `/api/mapbox/locations?mapboxId=${encodeURIComponent(
            suggestion.mapboxId,
          )}&language=${language}&sessionToken=${encodeURIComponent(
            sessionToken.current,
          )}`,
        )

      const result =
        (await response.json()) as
        RetrieveResponse

      const selectedLocation =
        result.data?.location

      if (
        !response.ok ||
        !result.ok ||
        !selectedLocation
      ) {
        return
      }

      setLocationQuery(
        selectedLocation.label,
      )

      setLocationInputFocused(
        false,
      )

      sessionToken.current =
        crypto.randomUUID()

      updateUrl({
        place:
          selectedLocation.label,

        lat:
          String(
            selectedLocation.latitude,
          ),

        lng:
          String(
            selectedLocation.longitude,
          ),

        country:
          selectedLocation.countryCode,
      })
    } finally {
      setSearchingLocation(
        false,
      )
    }
  }

  function applyCurrentLocation() {
    if (
      location?.latitude !==
        null &&
      location?.latitude !==
        undefined &&
      location.longitude !==
        null &&
      location.longitude !==
        undefined
    ) {
      setLocationQuery(
        locationLabel,
      )

      updateUrl({
        place:
          locationLabel,

        lat:
          String(
            location.latitude,
          ),

        lng:
          String(
            location.longitude,
          ),

        country:
          location.countryCode,
      })

      return
    }

    setPendingDeviceLocation(
      true,
    )

    void detectPreciseLocation()
  }

  // Apply a newly arrived device location to the URL, once.
  const appliedDeviceLocation =
    useRef<
      Record<string, string | null | undefined> | null
    >(null)

  useEffect(() => {
    if (
      !deviceLocationToApply ||
      appliedDeviceLocation.current ===
        deviceLocationToApply
    ) {
      return
    }

    appliedDeviceLocation.current =
      deviceLocationToApply

    updateUrl(
      deviceLocationToApply,
    )
  }, [
    deviceLocationToApply,
    updateUrl,
  ])

  function clearLocation() {
    setLocationQuery(
      "",
    )

    setSuggestions([])

    updateUrl({
      place: null,
      lat: null,
      lng: null,
      country: null,
    })
  }

  function submitSearch(
    event:
      FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    updateUrl({
      q:
        query.trim() ||
        null,
    })
  }

  function changeCategory(
    category:
      EventCategory,
  ) {
    updateUrl({
      category:
        category === "All"
          ? null
          : category,
    })
  }

  return (
    <div className="mt-8">
      <form
        onSubmit={
          submitSearch
        }
        // TicketTock gradient border (lime, light blue, pink) with a soft glow.
        style={{
          background:
            "linear-gradient(#14171b, #14171b) padding-box, linear-gradient(90deg, #C7FF1A, #45DFFF, #FF65D8) border-box",
        }}
        className="rounded-3xl border-2 border-transparent p-3 shadow-[0_0_45px_rgba(69,223,255,0.18)] sm:p-4"
      >
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.72fr)_auto]">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#45dfff]"
            />

            <input
              type="search"
              value={
                query
              }
              onChange={(
                event,
              ) =>
                setQuery(
                  event.target
                    .value,
                )
              }
              placeholder={t(
                "searchPlaceholder",
              )}
              aria-label={t(
                "searchLabel",
              )}
              className="h-12 w-full rounded-2xl border border-white/15 bg-[#1c2026] pl-11 pr-10 text-sm font-medium text-white outline-none transition placeholder:text-white/50 hover:border-white/25 focus:border-[#45dfff]/70 focus:ring-2 focus:ring-[#45dfff]/20"
            />

            {query && (
              <button
                type="button"
                onClick={() =>
                  setQuery("")
                }
                aria-label={t(
                  "clearSearch",
                )}
                className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white"
              >
                <X
                  aria-hidden="true"
                  className="h-4 w-4"
                />
              </button>
            )}
          </div>

          <div className="relative">
            {searchingLocation ? (
              <LoaderCircle
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-1/2 z-10 h-4 w-4 -translate-y-1/2 animate-spin text-[#c7ff1a]"
              />
            ) : (
              <MapPin
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-[#ff65d8]"
              />
            )}

            <input
              type="search"
              value={
                locationQuery
              }
              onFocus={() =>
                setLocationInputFocused(
                  true,
                )
              }
              onBlur={() => {
                window.setTimeout(
                  () => {
                    setLocationInputFocused(
                      false,
                    )

                    setSuggestions([])
                  },
                  150,
                )
              }}
              onChange={(
                event,
              ) => {
                setLocationQuery(
                  event.target
                    .value,
                )

                setLocationInputFocused(
                  true,
                )

                // Not a searchable new place: clear old suggestions.
                const nextQuery =
                  event.target.value.trim()

                if (
                  nextQuery.length < 2 ||
                  nextQuery ===
                    initialPlace
                ) {
                  setSuggestions([])
                }
              }}
              autoComplete="off"
              placeholder={t(
                "locationPlaceholder",
              )}
              aria-label={t(
                "locationLabel",
              )}
              className="h-12 w-full rounded-2xl border border-white/15 bg-[#1c2026] pl-11 pr-10 text-sm font-medium text-white outline-none transition placeholder:text-white/50 hover:border-white/25 focus:border-[#45dfff]/70 focus:ring-2 focus:ring-[#45dfff]/20"
            />

            {initialPlace && (
              <button
                type="button"
                onClick={
                  clearLocation
                }
                aria-label={t(
                  "clearLocation",
                )}
                className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white"
              >
                <X
                  aria-hidden="true"
                  className="h-4 w-4"
                />
              </button>
            )}

            {locationInputFocused &&
              visibleSuggestions.length >
                0 && (
                <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-white/10 bg-[#15181b] shadow-2xl">
                  {visibleSuggestions.map(
                    (
                      suggestion,
                    ) => (
                      <button
                        key={
                          suggestion.mapboxId
                        }
                        type="button"
                        onMouseDown={(
                          event,
                        ) =>
                          event.preventDefault()
                        }
                        onClick={() =>
                          selectLocation(
                            suggestion,
                          )
                        }
                        className="flex w-full gap-3 border-b border-white/5 px-4 py-3.5 text-left transition last:border-b-0 hover:bg-white/5"
                      >
                        <MapPin
                          aria-hidden="true"
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#c7ff1a]"
                        />

                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-white">
                            {
                              suggestion.name
                            }
                          </span>

                          <span className="mt-1 block truncate text-xs text-white/75">
                            {
                              suggestion.description
                            }
                          </span>
                        </span>
                      </button>
                    ),
                  )}
                </div>
              )}
          </div>

          <button
            type="submit"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#c7ff1a] px-7 text-sm font-black text-black shadow-[0_0_28px_rgba(199,255,26,0.35)] transition hover:-translate-y-0.5 hover:bg-[#d5ff52]"
          >
            <Search
              aria-hidden="true"
              className="h-4 w-4"
            />

            {t(
              "searchAction",
            )}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1">
          <p className="text-xs font-semibold text-[#45dfff]/80">
            {initialPlace
              ? t(
                "searchingNear",
                {
                  location:
                    initialPlace,
                },
              )
              : t(
                "searchingGlobally",
              )}
          </p>

          <button
            type="button"
            onClick={
              applyCurrentLocation
            }
            disabled={
              locationLoading ||
              detecting ||
              pendingDeviceLocation
            }
            className="inline-flex items-center gap-2 text-xs font-bold text-[#c7ff1a] transition hover:text-[#d5ff52] disabled:cursor-wait disabled:opacity-50"
          >
            {detecting ||
            pendingDeviceLocation ? (
              <LoaderCircle
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin"
              />
            ) : (
              <LocateFixed
                aria-hidden="true"
                className="h-3.5 w-3.5"
              />
            )}

            {t(
              "useMyLocation",
            )}
          </button>
        </div>
      </form>

      <div className="mt-6">
        <CategoryFilters
          selectedCategory={
            initialCategory
          }
          onCategoryChange={
            changeCategory
          }
        />
      </div>
    </div>
  )
}