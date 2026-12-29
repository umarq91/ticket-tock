// app/layout.tsx

import type {
  Metadata,
  Viewport,
} from "next"
import localFont from "next/font/local"
import {
  NextIntlClientProvider,
} from "next-intl"
import {
  getLocale,
  getMessages,
  getTranslations,
} from "next-intl/server"
import {
  Analytics,
} from "@vercel/analytics/next"

import "./globals.css"
import "@/components/motion/motion.css"

import {
  MetaPixel,
} from "@/components/analytics/MetaPixel"
import {
  TrackClicks,
} from "@/components/analytics/TrackClicks"

import {
  AuthProvider,
} from "@/components/AuthProvider"
import {
  Footer,
} from "@/components/Footer"
import {
  Navbar,
} from "@/components/Navbar"
import { LocationProvider } from "@/components/location/LocationProvider"
import { NotificationProvider } from "@/components/notifications/NotificationProvider"
import { NotificationToast } from "@/components/notifications/NotificationToast"
import { RegisterServiceWorker } from "@/components/pwa/RegisterServiceWorker"
import { StagingBadge } from "@/components/StagingBadge"
import {
  isStagingDeployment,
} from "@/lib/deployment/environment"
import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import { APP_STORE_ID } from "@/lib/appStores"
// import { InstallTicketTockBanner } from "@/components/pwa/InstallTicketTockBanner"

const inter = localFont({
  src: "../assets/fonts/Inter-Latin.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
})

const anton = localFont({
  src: "../assets/fonts/Anton-Regular.ttf",
  variable: "--font-anton",
  display: "swap",
})

const mono = localFont({
  src: "../assets/fonts/GeistMono-Bold.ttf",
  weight: "700",
  variable: "--font-numbers",
  display: "swap",
  preload: false,
})

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      PRIMARY_TICKETING_ENABLED ? "Metadata" : "ResaleMvp",
    )
  const siteTitle = t(PRIMARY_TICKETING_ENABLED ? "title" : "metaTitle")
  const siteDescription = t(PRIMARY_TICKETING_ENABLED ? "description" : "metaDescription")

  const appUrl =
    process.env
      .NEXT_PUBLIC_APP_URL ??
    "http://localhost:3000"

  // Staging (DEPLOY_ENV=staging): "[STAGING]" in every page title and a
  // noindex signal for search engines. Live is unchanged.
  const isStaging =
    isStagingDeployment()

  const titlePrefix =
    isStaging
      ? "[STAGING] "
      : ""

  return {
    metadataBase:
      new URL(appUrl),

    title: {
      default:
        `${titlePrefix}${siteTitle}`,
      template:
        `${titlePrefix}%s | ${siteTitle}`,
    },

    description:
      siteDescription,

    applicationName:
      "Ticket-Tock",

    // iPhone Safari shows the "Open in App Store" banner at the top.
    ...(PRIMARY_TICKETING_ENABLED ? { itunes: { appId: APP_STORE_ID } } : {}),

    appleWebApp: {
      capable: true,
      title:
        "Ticket-Tock",
      statusBarStyle:
        "black",
    },

    category:
      "events",

    robots:
      isStaging
        ? {
          index: false,
          follow: false,
          nocache: true,
          googleBot: {
            index: false,
            follow: false,
          },
        }
        : {
          index: true,
          follow: true,
        },

    openGraph: {
      type: "website",
      siteName:
        "Ticket-Tock",
      title:
        siteTitle,
      description:
        siteDescription,
      url: "/",
    },

    twitter: {
      card:
        "summary_large_image",
      title:
        siteTitle,
      description:
        siteDescription,
    },
  }
}

export const viewport:
  Viewport = {
  themeColor: "#08090b",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

// The texts of the notifications themselves are only used on the server
// (lib/notifications/present.ts), so they are not sent to the browser.
const SERVER_ONLY_MESSAGES = ["NoticesResale", "NoticesPlatform"]

async function getClientMessages() {
  return Object.fromEntries(
    Object.entries(await getMessages())
      .filter(([namespace]) => !SERVER_ONLY_MESSAGES.includes(namespace)),
  )
}

export default async function RootLayout({
  children,
}: Readonly<{
  children:
  React.ReactNode
}>) {
  const [
    locale,
    messages,
  ] = await Promise.all([
    getLocale(),
    getClientMessages(),
  ])

  // Changes on every router.refresh(), which tells the notifications to check
  // for what the person's own action just changed.
  const renderedAt =
    new Date().getTime()

  return (
    <html
      lang={locale}
      className={`${inter.variable} ${anton.variable} ${mono.variable} bg-[#08090b]`}
      style={{
        backgroundColor:
          "#08090b",
        colorScheme:
          "dark",
      }}
    >
      <body
        className={`${inter.className} min-h-screen min-h-[100dvh] bg-[#08090b] text-white antialiased`}
      >
        <NextIntlClientProvider
          locale={locale}
          messages={messages}
          timeZone={"America/Mexico_City"}
        >
          <LocationProvider>
            <AuthProvider>
              <NotificationProvider renderedAt={renderedAt}>
                <div className="flex min-h-screen min-h-[100dvh] flex-col bg-[#08090b]">
                  <RegisterServiceWorker />
                  {/* <InstallTicketTockBanner /> */}

                  <Navbar />

                  <div className="min-w-0 flex-1">
                    {children}
                  </div>

                  <Footer />
                </div>

                <NotificationToast />
              </NotificationProvider>
            </AuthProvider>
          </LocationProvider>
        </NextIntlClientProvider>

        <StagingBadge />
        <Analytics />
        <TrackClicks />
        <MetaPixel />
      </body>
    </html>
  )
}