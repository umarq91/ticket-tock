// lib/getClientIp.ts

export function getClientIp(
  request: Request,
) {
  const forwardedFor =
    request.headers.get(
      "x-forwarded-for",
    )

  if (forwardedFor) {
    const firstAddress =
      forwardedFor
        .split(",")[0]
        ?.trim()

    if (firstAddress) {
      return firstAddress
    }
  }

  const realIp =
    request.headers.get(
      "x-real-ip",
    )

  if (realIp) {
    return realIp.trim()
  }

  const cloudflareIp =
    request.headers.get(
      "cf-connecting-ip",
    )

  if (cloudflareIp) {
    return cloudflareIp.trim()
  }

  return "127.0.0.1"
}