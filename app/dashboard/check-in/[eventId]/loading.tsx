import { PageSkeleton, RowsSkeleton } from "@/components/dashboard/DashboardSkeleton"
import { Skeleton } from "@/components/motion"

export default function Loading() {
  return (
    <PageSkeleton>
      <Skeleton className="h-14 rounded-md" />
      <Skeleton className="mt-3 h-11 w-72 max-w-full rounded-full" />
      <div className="mt-6"><RowsSkeleton rows={8} /></div>
    </PageSkeleton>
  )
}
