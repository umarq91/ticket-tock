import { PageSkeleton } from "@/components/dashboard/DashboardSkeleton"
import { Skeleton } from "@/components/motion"

export default function Loading() {
  return (
    <PageSkeleton>
      <Skeleton className="h-96 rounded-[14px] lg:h-72" />
      <div className="mt-10 space-y-2">
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    </PageSkeleton>
  )
}
