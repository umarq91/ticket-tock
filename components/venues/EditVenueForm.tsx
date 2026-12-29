"use client"

import Link from "next/link"
import {
  useRouter,
} from "next/navigation"
import {
  AlertCircle,
  Building2,
  Check,
  LoaderCircle,
  MapPin,
  Save,
  Search,
} from "lucide-react"
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react"
import {
  useLocale,
  useTranslations,
} from "next-intl"

interface AddressResult {
  name: string
  mapboxId: string
  address: string
  addressLine1: string
  city: string
  region: string | null
  postalCode: string | null
  country: string
  countryCode: string
  timezone: string

  geo: {
    type: "Point"
    coordinates: [
      number,
      number,
    ]
  }
}

interface VenueSuggestion {
  mapboxId: string
  name: string
  address: string
}

interface SuggestResponse {
  ok: boolean

  data?: {
    suggestions:
    VenueSuggestion[]
  }

  error?: {
    code?: string
  }
}

interface RetrieveResponse {
  ok: boolean

  data?: {
    result:
    AddressResult
  }

  error?: {
    code?: string
  }
}

interface UpdateVenueResponse {
  ok: boolean

  error?: {
    code?: string
  }
}

interface EditVenueFormProps {
  venueId: string
  initialName: string
  initialAddress: string
  initialAddressLine2:
  | string
  | null
  initialCapacity:
  | number
  | null
}

const inputClassName =
  "mt-2 h-12 w-full rounded-xl border border-white/10 bg-[#0b0c0e] px-4 text-sm text-white outline-none transition placeholder:text-white/20 focus:border-[#c7ff1a]/60 focus:ring-2 focus:ring-[#c7ff1a]/10"

export function EditVenueForm({
  venueId,
  initialName,
  initialAddress,
  initialAddressLine2,
  initialCapacity,
}: EditVenueFormProps) {
  const t =
    useTranslations(
      "EditVenueForm",
    )

  const locale =
    useLocale()

  const router =
    useRouter()

  const sessionToken =
    useRef(
      crypto.randomUUID(),
    )

  const [
    venueName,
    setVenueName,
  ] = useState(
    initialName,
  )

  const [
    addressQuery,
    setAddressQuery,
  ] = useState(
    initialAddress,
  )

  const [
    addressChanged,
    setAddressChanged,
  ] = useState(false)

  const [
    results,
    setResults,
  ] = useState<
    VenueSuggestion[]
  >([])

  const [
    selectedAddress,
    setSelectedAddress,
  ] = useState<
    AddressResult | null
  >(null)

  const [
    searching,
    setSearching,
  ] = useState(false)

  const [
    submitting,
    setSubmitting,
  ] = useState(false)

  const [
    errorCode,
    setErrorCode,
  ] = useState<
    string | null
  >(null)

  function getMapboxLanguage() {
    if (
      locale.startsWith(
        "pt",
      )
    ) {
      return "pt"
    }

    if (
      locale.startsWith(
        "en",
      )
    ) {
      return "en"
    }

    return "es"
  }

  // Results are cleared where the query changes (input handler) and when an
  // address is chosen (selectAddress), not here.
  useEffect(() => {
    if (
      !addressChanged ||
      selectedAddress ||
      addressQuery.trim().length <
      3
    ) {
      return
    }

    const controller =
      new AbortController()

    const timeout =
      window.setTimeout(
        async () => {
          setSearching(true)

          try {
            const response =
              await fetch(
                `/api/mapbox/search?q=${encodeURIComponent(
                  addressQuery,
                )}&language=${getMapboxLanguage()}&sessionToken=${encodeURIComponent(
                  sessionToken.current,
                )}`,
                {
                  signal:
                    controller.signal,
                },
              )

            const result =
              (await response.json()) as
              SuggestResponse

            if (
              response.ok &&
              result.ok
            ) {
              setResults(
                result.data
                  ?.suggestions ?? [],
              )
            } else {
              setResults([])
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

            setResults([])
          } finally {
            setSearching(false)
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
    addressChanged,
    addressQuery,
    locale,
    selectedAddress,
  ])

  async function selectAddress(
    suggestion:
      VenueSuggestion,
  ) {
    setSearching(true)
    setResults([])
    setErrorCode(null)

    try {
      const response =
        await fetch(
          `/api/mapbox/search?mapboxId=${encodeURIComponent(
            suggestion.mapboxId,
          )}&language=${getMapboxLanguage()}&sessionToken=${encodeURIComponent(
            sessionToken.current,
          )}`,
        )

      const result =
        (await response.json()) as
        RetrieveResponse

      const address =
        result.data?.result

      if (
        !response.ok ||
        !result.ok ||
        !address
      ) {
        setErrorCode(
          result.error?.code ??
          "address_search_failed",
        )

        return
      }

      setSelectedAddress(
        address,
      )

      setVenueName(
        address.name,
      )

      setAddressQuery(
        `${address.name}, ${address.address}`,
      )

      setAddressChanged(true)
    } catch {
      setErrorCode(
        "network_error",
      )
    } finally {
      setSearching(false)
    }
  }

  async function handleSubmit(
    event:
      FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (submitting) {
      return
    }

    if (
      addressChanged &&
      !selectedAddress
    ) {
      setErrorCode(
        "select_address",
      )

      return
    }

    const formData =
      new FormData(
        event.currentTarget,
      )

    const capacityValue =
      String(
        formData.get(
          "capacity",
        ) ?? "",
      ).trim()

    setSubmitting(true)
    setErrorCode(null)

    try {
      const response =
        await fetch(
          `/api/promoter/venues/${venueId}`,
          {
            method: "PATCH",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              name:
                String(
                  formData.get(
                    "name",
                  ) ?? "",
                ).trim(),

              addressLine2:
                String(
                  formData.get(
                    "addressLine2",
                  ) ?? "",
                ).trim() ||
                null,

              capacity:
                capacityValue
                  ? Number(
                    capacityValue,
                  )
                  : null,

              ...(addressChanged &&
                selectedAddress
                ? {
                  addressQuery:
                    selectedAddress
                      .address,

                  language:
                    getMapboxLanguage(),
                }
                : {}),
            }),
          },
        )

      const result =
        (await response.json()) as
        UpdateVenueResponse

      if (
        !response.ok ||
        !result.ok
      ) {
        setErrorCode(
          result.error?.code ??
          "venue_update_failed",
        )

        return
      }

      router.push(
        "/dashboard/venues",
      )

      router.refresh()
    } catch {
      setErrorCode(
        "network_error",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={
        handleSubmit
      }
      className="mt-10 rounded-3xl border border-white/10 bg-[#111316] p-6 sm:p-8"
    >
      {errorCode && (
        <div
          role="alert"
          className="mb-6 flex gap-3 rounded-2xl border border-red-400/15 bg-red-400/5 p-4 text-sm text-red-200"
        >
          <AlertCircle className="h-5 w-5 shrink-0" />

          {t.has(
            `errors.${errorCode}`,
          )
            ? t(
              `errors.${errorCode}`,
            )
            : t(
              "errors.venue_update_failed",
            )}
        </div>
      )}

      <div className="space-y-6">
        <input
          type="hidden"
          name="name"
          value={venueName}
        />

        <div className="relative">
          <label
            htmlFor="address"
            className="text-sm font-semibold text-white"
          >
            {t(
              "fields.address",
            )}
          </label>

          <p className="mt-1 text-xs text-white/70">
            {t(
              "fields.addressHelp",
            )}
          </p>

          <div className="relative">
            {searching ? (
              <LoaderCircle className="absolute left-4 top-6 h-4 w-4 animate-spin text-[#c7ff1a]" />
            ) : (
              <Search className="absolute left-4 top-6 h-4 w-4 text-white/70" />
            )}

            <input
              id="address"
              type="search"
              value={
                addressQuery
              }
              autoComplete="off"
              onChange={(
                event,
              ) => {
                const nextValue =
                  event.target.value

                setAddressQuery(
                  nextValue,
                )

                setSelectedAddress(
                  null,
                )

                setAddressChanged(
                  nextValue.trim() !==
                  initialAddress.trim(),
                )

                // Back to the saved address, or too short to search: clear
                // old results (as before).
                if (
                  nextValue.trim() ===
                    initialAddress.trim() ||
                  nextValue.trim().length < 3
                ) {
                  setResults([])
                }
              }}
              className={`${inputClassName} pl-11`}
            />
          </div>

          {results.length >
            0 && (
              <div className="absolute z-20 mt-2 w-full overflow-hidden rounded-2xl border border-white/10 bg-[#15181b] shadow-2xl">
                {results.map(
                  (result) => (
                    <button
                      key={
                        result.mapboxId
                      }
                      type="button"
                      onClick={() =>
                        selectAddress(
                          result,
                        )
                      }
                      className="flex w-full gap-3 border-b border-white/5 px-4 py-4 text-left transition last:border-b-0 hover:bg-white/5"
                    >
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#c7ff1a]" />

                      <span>
                        <span className="block text-sm text-white">
                          {
                            result.name
                          }
                        </span>

                        <span className="mt-1 block text-xs text-white/75">
                          {
                            result.address
                          }
                        </span>
                      </span>
                    </button>
                  ),
                )}
              </div>
            )}
        </div>

        {!addressChanged && (
          <div className="rounded-2xl border border-[#c7ff1a]/20 bg-[#c7ff1a]/5 p-4">
            <div className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#c7ff1a] text-black">
                <Check className="h-4 w-4" />
              </span>

              <div>
                <p className="text-sm font-semibold text-white">
                  {t(
                    "currentAddress",
                  )}
                </p>

                <p className="mt-1 text-xs leading-5 text-white/80">
                  {
                    initialAddress
                  }
                </p>
              </div>
            </div>
          </div>
        )}

        {selectedAddress && (
          <div className="rounded-2xl border border-[#c7ff1a]/20 bg-[#c7ff1a]/5 p-4">
            <div className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#c7ff1a] text-black">
                <Check className="h-4 w-4" />
              </span>

              <div>
                <p className="text-sm font-semibold text-white">
                  {t(
                    "newAddress",
                  )}
                </p>

                <p className="mt-2 text-sm font-bold text-[#c7ff1a]">
                  {
                    selectedAddress.name
                  }
                </p>

                <p className="mt-1 text-xs leading-5 text-white/80">
                  {
                    selectedAddress.address
                  }
                </p>
              </div>
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="addressLine2"
            className="text-sm font-semibold text-white"
          >
            {t(
              "fields.addressLine2",
            )}
          </label>

          <input
            id="addressLine2"
            name="addressLine2"
            maxLength={200}
            defaultValue={
              initialAddressLine2 ??
              ""
            }
            placeholder={t(
              "fields.addressLine2Placeholder",
            )}
            className={
              inputClassName
            }
          />
        </div>

        <div>
          <label
            htmlFor="capacity"
            className="text-sm font-semibold text-white"
          >
            {t(
              "fields.capacity",
            )}
          </label>

          <input
            id="capacity"
            name="capacity"
            type="number"
            min={1}
            max={1000000}
            defaultValue={
              initialCapacity ??
              ""
            }
            placeholder="5000"
            className={
              inputClassName
            }
          />
        </div>
      </div>

      <div className="mt-8 flex flex-col-reverse justify-between gap-3 border-t border-white/5 pt-6 sm:flex-row">
        <Link
          href="/dashboard/venues"
          className="inline-flex h-11 items-center justify-center rounded-full border border-white/10 px-6 text-sm font-semibold text-white transition hover:bg-white/5"
        >
          {t(
            "actions.cancel",
          )}
        </Link>

        <button
          type="submit"
          disabled={
            submitting ||
            (
              addressChanged &&
              !selectedAddress
            )
          }
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#c7ff1a] px-6 text-sm font-bold text-black transition hover:bg-[#d5ff52] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}

          {submitting
            ? t(
              "actions.saving",
            )
            : t(
              "actions.save",
            )}
        </button>
      </div>
    </form>
  )
}