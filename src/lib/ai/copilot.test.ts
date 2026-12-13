import { describe, expect, it } from "vitest"
import { answerCopilotLocal } from "./copilot"
import type { ErpSnapshot } from "./types"

const snapshot: ErpSnapshot = {
  todayIso: "2026-10-22",
  products: [
    {
      id: "maggi",
      name: "Maggi 2-Minute Masala Noodles 70g",
      category: "Snacks & Biscuits",
      unit: "packet",
      stock: 4,
      minStock: 12,
      purchasePrice: 11.5,
      sellingPrice: 14,
      gst: 12,
    },
  ],
  sales: [
    {
      id: "s1",
      invoiceNo: "INV-1",
      createdAt: "2026-10-22T08:00:00.000Z",
      total: 280,
      profit: 40,
      customerName: "Walk-in",
      items: [
        {
          productId: "maggi",
          name: "Maggi",
          quantity: 10,
          costAtSale: 11.5,
          sellingPrice: 14,
        },
      ],
    },
  ],
  purchases: [],
  customers: [{ id: "c1", name: "Ramesh", outstanding: 1420, creditLimit: 5000 }],
  suppliers: [],
  expenses: [],
}

describe("copilot local answers", () => {
  it("answers today's sale from snapshot", () => {
    const answer = answerCopilotLocal("Aaj ka sale dikhao", snapshot)
    expect(answer.text).toContain("280")
    expect(answer.source).toBe("local")
  })

  it("answers maggi stock", () => {
    const answer = answerCopilotLocal("Maggi ka stock kitna hai?", snapshot)
    expect(answer.text).toContain("4")
  })
})
