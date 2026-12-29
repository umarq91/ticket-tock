import { mobileCorsHeaders } from "@/lib/mobile-auth/cors"

export function apiResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { ...mobileCorsHeaders, "Cache-Control": "no-store" } })
}

export function apiFailure(error: string, status: number) {
  return apiResponse({ success: false, error }, status)
}
