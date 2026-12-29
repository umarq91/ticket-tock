import "server-only"
import { requireAppOrWebUser } from "@/lib/mobile-auth/requireAppOrWebUser"
import { auth } from "@/auth"
import { dbConnect } from "@/lib/dbConnect"
import User from "@/models/User"

export async function getExternalResaleReviewAdmin(request?: Request) {
  if (request) {
    const user = await requireAppOrWebUser(request)
    if (!user || user.role !== "admin") return null
    await dbConnect()
    return (await User.findById(user.id).select("_id").lean())?._id ?? null
  }
  const session = await auth()
  if (!session?.user?.id) return null
  await dbConnect()
  const user = await User.findById(session.user.id)
    .select("role accountStatus sessionVersion").lean()
  return user?.role === "admin" &&
    user.accountStatus === "active" &&
    (user.sessionVersion ?? 0) === session.user.sessionVersion
    ? user._id : null
}
