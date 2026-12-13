import { describe, expect, it } from "vitest"
import type { Product } from "@/types/product"
import type { Sale } from "@/types/sale"
import { buildRestockSuggestions, daysUntilStockout, urgentRestockIds } from "./restock"

const oil: Product = {
  id: "oil",
  name: "Fortune Sunlite Sunflower Oil 1L",
  brand: "Fortune",
  category: "Groceries & Staples",
  barcode: "8906007281014",
  stock_quantity: 0,
  min_stock_alert: 8,
  unit: "litre",
  purchase_price: 135,
  selling_price: 155,
  gst_rate: 5,
}

describe("smart restock", () => {
  it("flags critical cover and suggests qty", () => {
    const now = new Date("2026-10-22T10:00:00.000Z")
    const sales: Sale[] = Array.from({ length: 7 }, (_, i) => ({
      id: `s${i}`,
      invoice_no: `INV-${i}`,
      items: [
        {
          product_id: "oil",
          name: oil.name,
          unit: "litre",
          selling_price: 155,
          cost_at_sale: 135,
          quantity: 2,
          line_base: 310,
          gst_percent: 5,
          line_gst: 15.5,
          line_total: 325.5,
        },
      ],
      sub_total: 310,
      discount: 0,
      gst_amount: 15.5,
      total_amount: 325.5,
      payment_method: "cash",
      payment_status: "paid",
      amount_paid: 325.5,
      created_at: new Date(now.getTime() - i * 24 * 3600 * 1000).toISOString(),
    }))

    const suggestions = buildRestockSuggestions({
      products: [oil],
      sales,
      purchases: [],
      now,
    })
    expect(suggestions[0]?.urgency).toBe("critical")
    expect(suggestions[0]?.suggestedQty).toBeGreaterThan(0)
  })

  it("computes days until stockout", () => {
    expect(daysUntilStockout(10, 2)).toBe(5)
    expect(daysUntilStockout(10, 0)).toBeNull()
  })
})
