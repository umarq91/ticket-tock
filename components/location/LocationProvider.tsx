"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  useLocale,
  useTranslations,
} from "next-intl"

import {
  DEFAULT_CITY,
  type PlaceResult,
} from "@/lib/location/cities"
import type {
  UserLocation,
} from "@/types/user-location"

// Give up on detection after this long and show the last city (or Mexico City).
const DETECT_TIMEOUT_MS = 5000

const SANTIAGO: UserLocation = {
  city: DEFAULT_CITY.name,
  country: null,
  countryCode: DEFAULT_CITY.countryCode,
  latitude: DEFAULT_CITY.latitude,
  longitude: DEFAULT_CITY.longitude,
  source: "unavailable",
}

function hasPlace(
  location: UserLocation | null | undefined,
): location is UserLocation {
  return Boolean(
    location &&
      (location.city ||
        location.countryCode),
  )
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit,
) {
  const controller =
    new AbortController()
  const timer =
    setTimeout(
      () => controller.abort(),
      DETECT_TIMEOUT_MS,
    )

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }
}

interface LocationContextValue {
  location:
    UserLocation | null

  locationLabel: string

  loading: boolean
  detecting: boolean

  error:
    | string
    | null

  // Return the saved location so search can use the new city before React re-renders.
  detectPreciseLocation:
    () => Promise<UserLocation | null>

  // The header city picker stores either choice in the location cookie.
  selectCity:
    (cityId: string) => Promise<UserLocation | null>

  selectPlace:
    (place: PlaceResult) => Promise<UserLocation | null>
}

const LocationContext =
  createContext<
    LocationContextValue | undefined
  >(undefined)

export function LocationProvider({
  children,
}: {
  children:
    React.ReactNode
}) {
  const locale =
    useLocale()

  const t =
    useTranslations(
      "Location",
    )

  const [
    location,
    setLocation,
  ] =
    useState<UserLocation | null>(
      null,
    )

  const [
    loading,
    setLoading,
  ] = useState(true)

  const [
    detecting,
    setDetecting,
  ] = useState(false)

  const [
    error,
    setError,
  ] = useState<
    string | null
  >(null)

  // The last city shown, so a failed or slow detection can go back to it.
  const lastLocation =
    useRef<UserLocation | null>(null)

  // Bumped by each detection or pick, so a slower, older one can't overwrite
  // a newer choice.
  const generation =
    useRef(0)

  const applyLocation =
    useCallback(
      (next: UserLocation) => {
        lastLocation.current = next
        setLocation(next)
        setError(null)
      },
      [],
    )

  const fallBack =
    useCallback(
      () => {
        setLocation(
          lastLocation.current ??
            SANTIAGO,
        )
      },
      [],
    )

  useEffect(() => {
    let active = true

    const myGeneration =
      generation.current

    // False once the person picked a city or asked for their location.
    const stillCurrent = () =>
      active &&
      myGeneration ===
        generation.current

    async function loadLocation() {
      try {
        const response =
          await fetchWithTimeout(
            "/api/location",
            {
              method: "GET",
              cache: "no-store",
            },
          )

        if (!response.ok) {
          throw new Error(
            "location_load_failed",
          )
        }

        const result =
          await response.json()

        if (stillCurrent()) {
          const loaded =
            hasPlace(result.location)
              ? (result.location as UserLocation)
              : SANTIAGO

          lastLocation.current = loaded
          setLocation(loaded)
        }
      } catch (loadError) {
        console.error(
          "Location loading error:",
          loadError,
        )

        if (stillCurrent()) {
          setLocation(SANTIAGO)
          setError(
            "location_load_failed",
          )
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    loadLocation()

    return () => {
      active = false
    }
  }, [])

  const detectPreciseLocation =
    useCallback(
      async (): Promise<UserLocation | null> => {
        if (
          !navigator.geolocation
        ) {
          setError(
            "geolocation_unsupported",
          )

          return null
        }

        const myGeneration =
          ++generation.current

        setDetecting(true)
        setError(null)

        try {
          const coordinates =
            await new Promise<GeolocationCoordinates>(
              (
                resolve,
                reject,
              ) => {
                navigator.geolocation.getCurrentPosition(
                  (position) =>
                    resolve(
                      position.coords,
                    ),

                  reject,

                  {
                    enableHighAccuracy:
                      false,

                    timeout:
                      DETECT_TIMEOUT_MS,

                    maximumAge:
                      5 *
                      60 *
                      1000,
                  },
                )
              },
            )

          const response =
            await fetchWithTimeout(
              "/api/location",
              {
                method: "POST",

                headers: {
                  "Content-Type":
                    "application/json",
                },

                body:
                  JSON.stringify({
                    latitude:
                      coordinates.latitude,

                    longitude:
                      coordinates.longitude,
                  }),
              },
            )

          const result =
            await response.json()

          if (!response.ok) {
            throw new Error(
              result.error ??
                "location_lookup_failed",
            )
          }

          if (
            myGeneration !==
            generation.current
          ) {
            return null
          }

          applyLocation(
            result.location,
          )

          return result.location
        } catch (locationError) {
          console.error(
            "Precise location error:",
            locationError,
          )

          if (
            myGeneration !==
            generation.current
          ) {
            return null
          }

          fallBack()

          if (
            locationError instanceof
              GeolocationPositionError &&
            locationError.code ===
              locationError.PERMISSION_DENIED
          ) {
            setError(
              "permission_denied",
            )
          } else {
            setError(
              "location_lookup_failed",
            )
          }

          return null
        } finally {
          if (
            myGeneration ===
            generation.current
          ) {
            setDetecting(false)
          }
        }
      },
      [
        applyLocation,
        fallBack,
      ],
    )

  const saveChoice =
    useCallback(
      async (
        body:
          | { cityId: string }
          | { place: PlaceResult },
      ): Promise<UserLocation | null> => {
        const myGeneration =
          ++generation.current

        setDetecting(false)

        try {
          const response =
            await fetch(
              "/api/location",
              {
                method: "PUT",
                headers: {
                  "Content-Type":
                    "application/json",
                },
                body:
                  JSON.stringify(body),
              },
            )

          if (!response.ok) {
            return null
          }

          const result =
            await response.json()

          if (
            myGeneration !==
              generation.current ||
            !hasPlace(result.location)
          ) {
            return null
          }

          applyLocation(
            result.location,
          )

          return result.location
        } catch (saveError) {
          console.error(
            "Saving city failed:",
            saveError,
          )

          return null
        }
      },
      [applyLocation],
    )

  const selectCity =
    useCallback(
      (cityId: string) =>
        saveChoice({ cityId }),
      [saveChoice],
    )

  const selectPlace =
    useCallback(
      (place: PlaceResult) =>
        saveChoice({ place }),
      [saveChoice],
    )

  const countryLabel =
    useMemo(() => {
      if (
        location?.country
      ) {
        return location.country
      }

      if (
        !location?.countryCode
      ) {
        return null
      }

      try {
        const displayNames =
          new Intl.DisplayNames(
            [locale],
            {
              type: "region",
            },
          )

        return (
          displayNames.of(
            location.countryCode,
          ) ??
          location.countryCode
        )
      } catch {
        return location.countryCode
      }
    }, [
      locale,
      location,
    ])

  const locationLabel =
    useMemo(() => {
      if (
        (loading && !location) ||
        detecting
      ) {
        return t("detecting")
      }

      const parts = [
        location?.city,
        countryLabel,
      ].filter(Boolean)

      if (
        parts.length > 0
      ) {
        return parts.join(", ")
      }

      return t("chooseLocation")
    }, [
      countryLabel,
      detecting,
      loading,
      location,
      t,
    ])

  const value =
    useMemo(
      () => ({
        location,
        locationLabel,
        loading,
        detecting,
        error,
        detectPreciseLocation,
        selectCity,
        selectPlace,
      }),
      [
        location,
        locationLabel,
        loading,
        detecting,
        error,
        detectPreciseLocation,
        selectCity,
        selectPlace,
      ],
    )

  return (
    <LocationContext.Provider
      value={value}
    >
      {children}
    </LocationContext.Provider>
  )
}

export function useUserLocation() {
  const context =
    useContext(
      LocationContext,
    )

  if (!context) {
    throw new Error(
      "useUserLocation must be used inside LocationProvider.",
    )
  }

  return context
}