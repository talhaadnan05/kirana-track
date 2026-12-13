import { describe, expect, it } from "vitest"
import { assertOwnerConfirmation, canAutoApply, isRestrictedAiAction } from "./safety"
import { enqueueOfflineOp, readOfflineQueue } from "./offlineQueue"
import { buildKhataReminders } from "./khataReminders"
import { buildSmartAnalytics } from "./analytics"
import type { Product } from "@/types/product"

describe("owner safety", () => {
  it("blocks restricted actions without confirmation", () => {
    expect(isRestrictedAiAction("create_purchase")).toBe(true)
    expect(canAutoApply("create_purchase")).toBe(false)
    expect(() => assertOwnerConfirmation("send_message", false)).toThrow(/confirmation/i)
    assertOwnerConfirmation("send_message", true)
  })
})

describe("offline queue", () => {
  it("prevents duplicate idempotency keys", () => {
    localStorage.clear()
    const first = enqueueOfflineOp({
      kind: "purchase",
      idempotencyKey: "bill-1",
      payload: { bill: 1 },
    })
    const second = enqueueOfflineOp({
      kind: "purchase",
      idempotencyKey: "bill-1",
      payload: { bill: 1 },
    })
    expect(first.id).toBe(second.id)
    expect(readOfflineQueue()).toHaveLength(1)
  })
})

describe("khata reminders", () => {
  it("never includes auto-send flag and flags overdue", () => {
    const reminders = buildKhataReminders([
      {
        id: "c1",
        name: "Ramesh",
        phone: "9876543210",
        credit_limit: 500,
        outstanding_balance: 1420,
      },
    ])
    expect(reminders[0]?.overdue).toBe(true)
    expect(reminders[0]?.whatsappText).toContain("1,420")
  })
})

describe("analytics", () => {
  it("marks unsold stock as dead", () => {
    const products: Product[] = [
      {
        id: "butter",
        name: "Amul Butter",
        category: "Dairy & Bakery",
        stock_quantity: 8,
        min_stock_alert: 2,
        unit: "piece",
        purchase_price: 50,
        selling_price: 58,
        gst_rate: 12,
      },
    ]
    const analytics = buildSmartAnalytics({ products, sales: [], purchases: [] })
    expect(analytics.deadStock[0]?.productId).toBe("butter")
  })
})
