// lib/s3.ts

import "server-only"

import {
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import {
  getSignedUrl,
} from "@aws-sdk/s3-request-presigner"

function requireEnvironmentValue(
  name: string,
) {
  const value =
    process.env[name]

  if (!value) {
    throw new Error(
      `${name} is not configured.`,
    )
  }

  return value
}

export const s3Bucket =
  requireEnvironmentValue(
    "S3_BUCKET",
  )

const publicBaseUrl =
  requireEnvironmentValue(
    "S3_PUBLIC_BASE_URL",
  ).replace(/\/+$/, "")

export const s3 =
  new S3Client({
    region:
      requireEnvironmentValue(
        "S3_REGION",
      ),

    credentials: {
      accessKeyId:
        requireEnvironmentValue(
          "S3_ACCESS_KEY_ID",
        ),

      secretAccessKey:
        requireEnvironmentValue(
          "S3_SECRET_ACCESS_KEY",
        ),
    },
  })

export function getS3PublicUrl(
  key: string,
) {
  const encodedKey =
    key
      .split("/")
      .map(encodeURIComponent)
      .join("/")

  return `${publicBaseUrl}/${encodedKey}`
}

export async function createS3UploadUrl({
  key,
  contentType,
}: {
  key: string
  contentType: string
}) {
  return getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: s3Bucket,
      Key: key,
      ContentType:
        contentType,
    }),
    {
      expiresIn: 300,
    },
  )
}

export async function inspectS3Object(
  key: string,
) {
  return s3.send(
    new HeadObjectCommand({
      Bucket: s3Bucket,
      Key: key,
    }),
  )
}

export async function deleteS3Object(
  key: string,
) {
  await s3.send(
    new DeleteObjectCommand({
      Bucket: s3Bucket,
      Key: key,
    }),
  )
}