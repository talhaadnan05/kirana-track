import { describe, expect, it } from "vitest"
import type { Supplier } from "@/types/supplier"
import type { Product } from "@/types/product"
import type { ReceiptExtraction } from "./types"
import { buildBillLines, computeBillTotals, lineIsReady, matchSupplier, mergeDuplicateItems, newProductFromLine, safeBillDate, suggestSellingPrice } from "./billResolver"

const suppliers: Supplier[] = [
  { id: "s1", name: "Arora Traders", phone: "1", gstin: "23ABCDE1234F1Z5", outstanding_balance: 0 },
  { id: "s2", name: "Metro Cash & Carry", phone: "2", outstanding_balance: 0 },
]

const products = [{ id: "p1", name: "Wireless Mouse", category: "x", stock_quantity: 1, min_stock_alert: 1, unit: "piece", purchase_price: 1, selling_price: 2, gst_rate: 18 }] as Product[]

const extraction: ReceiptExtraction = {
  supplierName: "Arora Traders",
  billNo: "AT/1",
  purchaseDate: "2025-06-22",
  gstin: null,
  subtotal: 1000,
  gstAmount: 0,
  total: 1000,
  source: "ocr-text",
  notes: [],
  lines: [
    { rawName: "Wireless Mouse", quantity: 10, unitCost: 50, matchedProductId: "p1", matchedName: "Wireless Mouse", confidence: 0.98, needsNewProduct: false },
    { rawName: "Pen Blue", quantity: 100, unitCost: 5, matchedProductId: null, matchedName: null, confidence: 0, needsNewProduct: true },
  ],
}

describe("bill resolver", () => {
  it("matches supplier by GSTIN first, then name, else proposes a new one", () => {
    expect(matchSupplier({ supplierName: "zzz", gstin: "23ABCDE1234F1Z5" }, suppliers)).toMatchObject({ kind: "existing", supplierId: "s1", reason: "gstin" })
    expect(matchSupplier({ supplierName: "arora traders pvt", gstin: null }, suppliers)).toMatchObject({ supplierId: "s1", reason: "name" })
    expect(matchSupplier({ supplierName: "Brand New Agency", gstin: "27AAAAA0000A1Z5" }, suppliers)).toMatchObject({ kind: "new", name: "Brand New Agency" })
    expect(matchSupplier({ supplierName: null, gstin: null }, suppliers)).toBeNull()
  })

  it("auto-selects matched products and flags the rest for creation", () => {
    const lines = buildBillLines(extraction, products)
    expect(lines[0].matchedProductId).toBe("p1")
    expect(lines[0].createNew).toBe(false)
    expect(lines[1].matchedProductId).toBeNull()
    expect(lines[1].createNew).toBe(true)
    expect(lines.every(lineIsReady)).toBe(true)
    expect(newProductFromLine(lines[1]).selling_price).toBe(suggestSellingPrice(5))
  })

  it("checks totals and merges duplicates", () => {
    const lines = buildBillLines(extraction, products)
    expect(computeBillTotals(lines, { ...extraction, total: 5000, subtotal: 5000 }).looksConsistent).toBe(false)
    const ok = computeBillTotals(lines, { ...extraction, total: 1000, subtotal: 1000 })
    expect(ok.computed).toBe(1000)
    expect(mergeDuplicateItems([{ product_id: "a", quantity: 2, cost_per_unit: 10 }, { product_id: "a", quantity: 2, cost_per_unit: 20 }])).toEqual([{ product_id: "a", quantity: 4, cost_per_unit: 15 }])
  })

  it("never saves a future date", () => {
    const today = new Date("2026-10-22T10:00:00")
    expect(safeBillDate("2026-12-01", today)).toBe("2026-10-22")
    expect(safeBillDate("22-06-2025", today)).toBe("2025-06-22")
    expect(safeBillDate(null, today)).toBe("2026-10-22")
  })
})
