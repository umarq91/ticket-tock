// lib/dbConnect.ts

import "server-only"

import mongoose from "mongoose"

const MONGODB_URI =
  process.env.MONGODB_URI || ""

const MONGODB_DB_NAME =
  process.env.MONGODB_DB_NAME

if (!MONGODB_URI) {
  throw new Error(
    "MONGODB_URI is not configured",
  )
}

if (!MONGODB_DB_NAME) {
  throw new Error(
    "MONGODB_DB_NAME is not configured",
  )
}

interface MongooseCache {
  connection:
    | typeof mongoose
    | null
  promise:
    | Promise<typeof mongoose>
    | null
}

declare global {
  var mongooseCache:
    | MongooseCache
    | undefined
}

const cached =
  global.mongooseCache ?? {
    connection: null,
    promise: null,
  }

global.mongooseCache = cached

export async function dbConnect() {
  if (cached.connection) {
    return cached.connection
  }

  if (!cached.promise) {
    cached.promise = mongoose.connect(
      MONGODB_URI,
      {
        dbName: MONGODB_DB_NAME,
        bufferCommands: false,
      },
    )
  }

  try {
    cached.connection =
      await cached.promise

    return cached.connection
  } catch (error) {
    cached.promise = null

    throw error
  }
}