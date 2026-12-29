import { PageSkeleton, RowsSkeleton, StatsSkeleton } from "@/components/dashboard/DashboardSkeleton"
import { Skeleton } from "@/components/motion"

export default function Loading() {
  return (
    <PageSkeleton>
      <StatsSkeleton />
      <Skeleton className="mt-4 h-80 rounded-[12px]" />
      <div className="mt-12 grid gap-12 lg:grid-cols-2">
        <RowsSkeleton />
        <RowsSkeleton />
      </div>
    </PageSkeleton>
  )
}
