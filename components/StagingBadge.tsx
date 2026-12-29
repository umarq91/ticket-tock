// components/StagingBadge.tsx
//
// A small fixed badge shown on every page of the staging deployment
// (DEPLOY_ENV=staging). Renders nothing on live.
//
// Sits in the header's top-left corner, under the logo, like the test app's
// TEST pill, so it never covers page buttons.

import {
  isStagingDeployment,
} from "@/lib/deployment/environment"

export function StagingBadge() {
  if (!isStagingDeployment()) {
    return null
  }

  return (
    <div
      role="status"
      aria-label="Staging environment: test payments only"
      className="pointer-events-none fixed left-2 top-10 z-[2147483647] rounded-full bg-[#ff65d8] px-2 py-0.5 text-[11px] font-black uppercase tracking-[0.18em] text-black shadow-lg"
    >
      Test
    </div>
  )
}
