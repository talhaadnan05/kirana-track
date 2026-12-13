import type { RestrictedAiAction } from "./types"

const RESTRICTED: RestrictedAiAction[] = [
  "create_purchase",
  "adjust_stock",
  "change_price",
  "delete_data",
  "send_message",
]

export function isRestrictedAiAction(action: string): action is RestrictedAiAction {
  return (RESTRICTED as string[]).includes(action)
}

export function assertOwnerConfirmation(action: RestrictedAiAction, confirmed: boolean) {
  if (!confirmed) {
    throw new Error(`Owner confirmation required before ${action.replaceAll("_", " ")}`)
  }
}

export function canAutoApply(action: string) {
  return !isRestrictedAiAction(action)
}
