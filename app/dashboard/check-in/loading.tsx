import { PageSkeleton, RowsSkeleton } from "@/components/dashboard/DashboardSkeleton"
import { Skeleton } from "@/components/motion"

export default function Loading() {
  return (
    <PageSkeleton width="narrow">
      <Skeleton className="aspect-square w-full rounded-[14px] sm:aspect-[16/9]" />
      <div className="mt-12"><RowsSkeleton /></div>
    </PageSkeleton>
  )
}
