import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import BalanceRepayment from "@/models/BalanceRepayment"
import { syncNotifications } from "@/lib/notifications/sync"

interface UpdateBalanceRepaymentStatusParams {
  repaymentId:
    string
  status:
    | "failed"
    | "expired"
  failureReason?:
    string
}

export async function updateBalanceRepaymentStatus({
  repaymentId,
  status,
  failureReason,
}: UpdateBalanceRepaymentStatusParams) {
  if (
    !Types.ObjectId.isValid(
      repaymentId,
    )
  ) {
    return
  }

  await dbConnect()

  await BalanceRepayment.updateOne(
    {
      _id:
        repaymentId,
      status: {
        $nin: [
          "succeeded",
          "cancelled",
        ],
      },
    },
    {
      $set: {
        status,
        failureReason:
          failureReason ??
          null,
      },
    },
  )

  await syncNotifications("balance_repayment", repaymentId)
}