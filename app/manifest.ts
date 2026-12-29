import type {
  MetadataRoute,
} from "next"
import { RESALE_ENABLED } from "@/lib/features"

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",

    name:
      "Ticket-Tock",

    short_name:
      "Ticket-Tock",

    description:
      "Discover, buy, manage and securely resell verified event tickets.",

    start_url:
      "/",

    scope:
      "/",

    display:
      "standalone",

    background_color:
      "#08090b",

    theme_color:
      "#c7ff1a",

    categories: [
      "entertainment",
      "events",
      "shopping",
    ],

    icons: [
      {
        src:
          "/icons/tickettock-192.png",

        sizes:
          "192x192",

        type:
          "image/png",

        purpose:
          "any",
      },
      {
        src:
          "/icons/tickettock-512.png",

        sizes:
          "512x512",

        type:
          "image/png",

        purpose:
          "any",
      },
      {
        src:
          "/icons/tickettock-maskable-512.png",

        sizes:
          "512x512",

        type:
          "image/png",

        purpose:
          "maskable",
      },
    ],

    shortcuts: [
      {
        name:
          "My tickets",

        short_name:
          "Tickets",

        url:
          "/tickets",

        icons: [
          {
            src:
              "/icons/tickettock-192.png",

            sizes:
              "192x192",
          },
        ],
      },
      // Hidden while resale is switched off (lib/features.ts).
      ...(RESALE_ENABLED
        ? [
            {
              name:
                "Ticket resale",

              short_name:
                "Resale",

              url:
                "/resale",

              icons: [
                {
                  src:
                    "/icons/tickettock-192.png",

                  sizes:
                    "192x192",
                },
              ],
            },
          ]
        : []),
    ],
  }
}