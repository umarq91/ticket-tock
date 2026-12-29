// lib/api/apiResponse.ts

import {
  NextResponse,
} from "next/server"

export function apiError(
  code: string,
  status: number,
  details?: unknown,
) {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        ...(details !== undefined
          ? { details }
          : {}),
      },
    },
    {
      status,
    },
  )
}

export function apiSuccess<T>(
  data: T,
  status = 200,
) {
  return NextResponse.json(
    {
      ok: true,
      data,
    },
    {
      status,
    },
  )
}