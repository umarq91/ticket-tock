// app/global-error.tsx

"use client"

import {
  AlertOctagon,
  Home,
  Mail,
  RotateCcw,
} from "lucide-react"
import {
  useEffect,
} from "react"

import {
  useHydrated,
} from "@/lib/client/useHydrated"

interface GlobalErrorProps {
  error: Error & {
    digest?: string
  }

  reset: () => void
}

type EmergencyLocale =
  | "en"
  | "es-MX"
  | "pt-BR"

const translations = {
  en: {
    title:
      "Ticket-Tock is temporarily unavailable",

    description:
      "We encountered a problem while loading the application. Please try again.",

    reference:
      "Reference",

    reload:
      "Reload Ticket-Tock",

    home:
      "Go to the home page",

    contact:
      "If this keeps happening, email support@tickettock.app and include the reference.",
  },

  "es-MX": {
    title:
      "Ticket-Tock no está disponible temporalmente",

    description:
      "Encontramos un problema al cargar la aplicación. Inténtalo de nuevo.",

    reference:
      "Referencia",

    reload:
      "Recargar Ticket-Tock",

    home:
      "Ir a la página de inicio",

    contact:
      "Si sigue pasando, escríbenos a support@tickettock.app e incluye la referencia.",
  },

  "pt-BR": {
    title:
      "O Ticket-Tock está temporariamente indisponível",

    description:
      "Encontramos um problema ao carregar o aplicativo. Tente de novo.",

    reference:
      "Referência",

    reload:
      "Recarregar o Ticket-Tock",

    home:
      "Ir para a página inicial",

    contact:
      "Se continuar acontecendo, escreva para support@tickettock.app e informe a referência.",
  },
} satisfies Record<
  EmergencyLocale,
  {
    title: string
    description: string
    reference: string
    reload: string
    home: string
    contact: string
  }
>

function detectEmergencyLocale():
  EmergencyLocale {
  if (
    typeof document !==
    "undefined"
  ) {
    const localeCookie =
      document.cookie
        .split("; ")
        .find((cookie) =>
          cookie.startsWith(
            "tickettock-locale=",
          ),
        )
        ?.split("=")[1]

    // The Spanish code before Mexico.
    if (localeCookie === "es-CL") {
      return "es-MX"
    }

    if (
      localeCookie === "es-MX" ||
      localeCookie === "en" ||
      localeCookie === "pt-BR"
    ) {
      return localeCookie
    }
  }

  if (
    typeof navigator !==
      "undefined" &&
    navigator.language
      .toLowerCase()
      .startsWith("es")
  ) {
    return "es-MX"
  }

  if (
    typeof navigator !==
      "undefined" &&
    navigator.language
      .toLowerCase()
      .startsWith("pt")
  ) {
    return "pt-BR"
  }

  return "en"
}

export default function GlobalError({
  error,
  reset,
}: GlobalErrorProps) {
  // English until hydrated (as before), then the browser's cookie/language.
  const hydrated =
    useHydrated()

  const locale: EmergencyLocale =
    hydrated
      ? detectEmergencyLocale()
      : "en"

  useEffect(() => {
    console.error(
      "Ticket-Tock global error:",
      error,
    )
  }, [error])

  const t =
    translations[locale]

  return (
    <html lang={locale}>
      <body className="m-0 bg-[#08090b] font-sans text-white">
        <main className="flex min-h-screen items-center justify-center px-4 py-16">
          <div className="tt-stagger w-full max-w-lg">
            <span className="flex h-12 w-12 items-center justify-center rounded-md border border-red-400/30 bg-red-400/10 text-red-300">
              <AlertOctagon
                aria-hidden="true"
                className="h-6 w-6"
              />
            </span>

            <h1 className="mt-6 text-3xl font-bold leading-tight sm:text-4xl">
              {t.title}
            </h1>

            <p className="mt-3 text-base leading-7 text-white/78">
              {t.description}
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={reset}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-[#c7ff1a] px-6 text-sm font-bold text-black transition hover:bg-[#d5ff52]"
              >
                <RotateCcw
                  aria-hidden="true"
                  className="h-4 w-4"
                />

                {t.reload}
              </button>

              {/* A full page load: the app shell may be what failed. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a
                href="/"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-[#636468] px-6 text-sm font-semibold text-white transition hover:bg-[#222326]"
              >
                <Home
                  aria-hidden="true"
                  className="h-4 w-4"
                />

                {t.home}
              </a>
            </div>

            <p className="mt-8 flex gap-2 border-t border-[#333438] pt-5 text-sm leading-6 text-white/70">
              <Mail
                aria-hidden="true"
                className="mt-1 h-4 w-4 shrink-0 text-[#c7ff1a]"
              />

              {t.contact}
            </p>

            {error.digest && (
              <p className="mt-3 font-mono text-xs text-white/65">
                {t.reference}:{" "}
                {error.digest}
              </p>
            )}
          </div>
        </main>
      </body>
    </html>
  )
}