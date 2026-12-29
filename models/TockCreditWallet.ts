// models/TockCreditWallet.ts
//
// One row per customer, touched inside every transaction that holds their
// TockCredit, so two checkouts at the same moment can't spend the same
// credit twice (the second transaction conflicts and retries).

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

export interface ITockCreditWallet {
  userId: Types.ObjectId
  version: number
}

const TockCreditWalletSchema =
  new Schema<ITockCreditWallet>({
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    version: {
      type: Number,
      required: true,
      default: 0,
    },
  })

const TockCreditWallet =
  (models.TockCreditWallet as Model<ITockCreditWallet>) ||
  model<ITockCreditWallet>(
    "TockCreditWallet",
    TockCreditWalletSchema,
  )

export default TockCreditWallet
