import JSZip from "jszip"

import { requireAppOrWebUser } from "@/lib/mobile-auth/requireAppOrWebUser"

import {
    getAccountData,
} from "@/lib/account/getAccountData"

export const runtime =
    "nodejs"

export const dynamic =
    "force-dynamic"

function prettyJson(
    value: unknown,
) {
    return JSON.stringify(
        value,
        null,
        2,
    )
}

export async function GET(request: Request) {
    const authenticatedUser = await requireAppOrWebUser(request)

    if (
        !authenticatedUser?.id
    ) {
        return Response.json(
            {
                success:
                    false,
                message:
                    "Authentication required.",
            },
            {
                status:
                    401,
            },
        )
    }

    const data =
        await getAccountData(
            authenticatedUser.id,
        )

    if (!data) {
        return Response.json(
            {
                success:
                    false,
                message:
                    "Account not found.",
            },
            {
                status:
                    404,
            },
        )
    }

    const zip =
        new JSZip()

    zip.file(
        "README.txt",
        [
            "Ticket-Tock account data export",
            "",
            `Generated: ${data.generatedAt}`,
            "",
            "This archive contains data associated with your Ticket-Tock account.",
            "",
            "Security credentials such as password hashes, authentication token hashes,",
            "push notification credentials and ticket QR secrets are intentionally omitted.",
            "",
        ].join("\n"),
    )

    zip.file(
        "account.json",
        prettyJson(
            data.user,
        ),
    )

    const collections = Object.fromEntries(
        Object.entries(data).filter(([key]) => key !== "generatedAt" && key !== "user"),
    )

    for (
        const [
            name,
            records,
        ] of Object.entries(
            collections,
        )
    ) {
        zip.file(
            `${name}.json`,
            prettyJson(
                records,
            ),
        )
    }

    const archive =
        await zip.generateAsync({
            type:
                "arraybuffer",

            compression:
                "DEFLATE",

            compressionOptions: {
                level:
                    6,
            },
        })

    const date =
        new Date()
            .toISOString()
            .slice(
                0,
                10,
            )

    return new Response(
        archive,
        {
            status:
                200,

            headers: {
                "Content-Type":
                    "application/zip",

                "Content-Disposition":
                    `attachment; filename="tickettock-data-${date}.zip"`,

                "Cache-Control":
                    "no-store",
            },
        },
    )
}
