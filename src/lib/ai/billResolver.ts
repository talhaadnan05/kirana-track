import type { Product, ProductFormData } from "@/types/product"
import type { Supplier } from "@/types/supplier"
import type { ReceiptExtraction } from "./types"
import { normalizeBillDate } from "./receiptParser"

/** One editable line in the review screen. */
export interface BillLine {
  key: string
  rawName: string
  quantity: number
  unitCost: number
  gstPercent: number
  matchedProductId: string | null
  confidence: number
  /** When no catalog product is matched, create one automatically on confirm. */
  createNew: boolean
  newSellingPrice: number
  skip: boolean
}

export type SupplierDecision =
  | { kind: "existing"; supplierId: string; name: string; reason: "gstin" | "name" | "only-supplier" | "manual" }
  | { kind: "new"; name: string; gstin: string | null }

const AUTO_MATCH_THRESHOLD = 0.6

function norm(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()
}

export function matchSupplier(extraction: Pick<ReceiptExtraction, "supplierName" | "gstin">, suppliers: Supplier[]): SupplierDecision | null {
  if (extraction.gstin) {
    const byGst = suppliers.find((s) => (s.gstin || "").toUpperCase() === extraction.gstin?.toUpperCase())
    if (byGst) return { kind: "existing", supplierId: byGst.id, name: byGst.name, reason: "gstin" }
  }
  const name = extraction.supplierName ? norm(extraction.supplierName) : ""
  if (name) {
    const byName = suppliers.find((s) => {
      const n = norm(s.name)
      return n && (n === name || n.includes(name) || name.includes(n))
    })
    if (byName) return { kind: "existing", supplierId: byName.id, name: byName.name, reason: "name" }
    return { kind: "new", name: extraction.supplierName!.trim(), gstin: extraction.gstin }
  }
  if (suppliers.length === 1) {
    return { kind: "existing", supplierId: suppliers[0].id, name: suppliers[0].name, reason: "only-supplier" }
  }
  return null
}

export function suggestSellingPrice(cost: number, gstPercent = 0) {
  if (!(cost > 0)) return 0
  // 12% margin rounded up to the next rupee; shop owner can edit before confirming.
  return Math.ceil(cost * 1.12 * (1 + gstPercent / 100) - 1e-9)
}

export function buildBillLines(extraction: ReceiptExtraction, products: Product[]): BillLine[] {
  const seen = new Map<string, number>()
  return extraction.lines.map((line, index) => {
    const confident = Boolean(line.matchedProductId) && line.confidence >= AUTO_MATCH_THRESHOLD
    const matched = confident ? products.find((p) => p.id === line.matchedProductId) : undefined
    const productId = matched?.id ?? null
    if (productId) seen.set(productId, (seen.get(productId) ?? 0) + 1)
    return {
      key: `${index}-${line.rawName}`,
      rawName: line.rawName,
      quantity: line.quantity,
      unitCost: line.unitCost,
      gstPercent: line.gstPercent ?? matched?.gst_rate ?? 0,
      matchedProductId: productId,
      confidence: line.confidence,
      createNew: !productId,
      newSellingPrice: suggestSellingPrice(line.unitCost, 0),
      skip: false,
    }
  })
}

export interface BillTotals {
  computed: number
  billTotal: number | null
  /** Positive when bill says more than the lines add up to (GST is often not in line rates). */
  difference: number | null
  looksConsistent: boolean
}

export function computeBillTotals(lines: BillLine[], extraction: Pick<ReceiptExtraction, "total" | "subtotal">): BillTotals {
  const computed = Math.round(lines.filter((l) => !l.skip).reduce((sum, l) => sum + l.quantity * l.unitCost, 0) * 100) / 100
  const billTotal = extraction.total ?? null
  const reference = extraction.subtotal ?? billTotal
  const difference = reference == null ? null : Math.round((reference - computed) * 100) / 100
  const looksConsistent = reference == null ? true : Math.abs(reference - computed) <= Math.max(1, reference * 0.02) || Math.abs((billTotal ?? 0) - computed) <= Math.max(1, (billTotal ?? 0) * 0.02)
  return { computed, billTotal, difference, looksConsistent }
}

export function lineIsReady(line: BillLine) {
  if (line.skip) return false
  if (!(line.quantity > 0) || line.unitCost < 0) return false
  return Boolean(line.matchedProductId) || line.createNew
}

export interface ResolvedBill {
  purchaseDate: string
  billNo?: string
  supplier: SupplierDecision
  lines: BillLine[]
}

export function newProductFromLine(line: BillLine, unit = "packet"): ProductFormData {
  return {
    name: line.rawName.replace(/\s+/g, " ").trim(),
    brand: null,
    category: "Groceries & Staples",
    barcode: null,
    stock_quantity: 0,
    stock: 0,
    min_stock_alert: 5,
    low_stock_threshold: 5,
    unit,
    purchase_price: line.unitCost,
    selling_price: line.newSellingPrice > 0 ? line.newSellingPrice : suggestSellingPrice(line.unitCost),
    gst_rate: [0, 5, 12, 18, 28].includes(line.gstPercent) ? line.gstPercent : 0,
    gst_percent: [0, 5, 12, 18, 28].includes(line.gstPercent) ? line.gstPercent : 0,
    is_active: true,
  }
}

/** Collapse duplicate catalog products (same item printed twice on a bill) so stock is added once. */
export function mergeDuplicateItems(items: { product_id: string; quantity: number; cost_per_unit: number }[]) {
  const merged = new Map<string, { product_id: string; quantity: number; cost_per_unit: number; total: number }>()
  for (const item of items) {
    const existing = merged.get(item.product_id)
    if (!existing) {
      merged.set(item.product_id, { ...item, total: item.quantity * item.cost_per_unit })
    } else {
      existing.quantity += item.quantity
      existing.total += item.quantity * item.cost_per_unit
      existing.cost_per_unit = Math.round((existing.total / existing.quantity) * 100) / 100
    }
  }
  return [...merged.values()].map(({ product_id, quantity, cost_per_unit }) => ({ product_id, quantity, cost_per_unit }))
}

export function safeBillDate(raw: string | null | undefined, today: Date = new Date()) {
  const iso = normalizeBillDate(raw)
  const fallback = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`
  if (!iso) return fallback
  // A bill dated in the future is almost certainly an OCR/dd-mm mix-up.
  return new Date(iso).getTime() > today.getTime() + 24 * 3600 * 1000 ? fallback : iso
}
