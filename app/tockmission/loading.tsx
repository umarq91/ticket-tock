import { PageSkeleton, StatsSkeleton } from "@/components/dashboard/DashboardSkeleton"
import { Skeleton } from "@/components/motion"

export default function TockMissionLoading() {
  return (
    <PageSkeleton>
      <div className="space-y-8">
        <div className="border-y border-line py-5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="mt-4 h-10 w-48" />
          <Skeleton className="mt-4 h-11 w-36" />
        </div>
        <StatsSkeleton />
        <div className="border-y border-line py-5">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="mt-4 h-11 w-48" />
        </div>
      </div>
    </PageSkeleton>
  )
}
