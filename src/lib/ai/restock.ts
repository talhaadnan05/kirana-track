import type { Product } from "@/types/product"
import type { Purchase } from "@/types/purchase"
import type { Sale } from "@/types/sale"
import type { RestockSuggestion, AiUrgency } from "./types"

export interface RestockInput {
  products: Product[]
  sales: Sale[]
  purchases: Purchase[]
  now?: Date
  lookbackDays?: number
  targetCoverDays?: number
}

function stockOf(product: Product) {
  return Number(product.stock ?? product.stock_quantity) || 0
}

function minOf(product: Product) {
  return Number(product.low_stock_threshold ?? product.min_stock_alert) || 0
}

export function buildRestockSuggestions({
  products,
  sales,
  purchases,
  now = new Date(),
  lookbackDays = 14,
  targetCoverDays = 10,
}: RestockInput): RestockSuggestion[] {
  const since = new Date(now.getTime() - lookbackDays * 24 * 60 * 60 * 1000)
  const unitsSold = new Map<string, number>()

  for (const sale of sales) {
    const created = sale.created_at ? new Date(sale.created_at) : null
    if (created && created < since) continue
    for (const item of sale.items || []) {
      unitsSold.set(item.product_id, (unitsSold.get(item.product_id) || 0) + Number(item.quantity || 0))
    }
  }

  const lastBuy = new Map<string, { supplierId: string; supplierName: string; cost: number }>()
  const sortedPurchases = [...purchases].sort((a, b) =>
    (b.purchase_date || "").localeCompare(a.purchase_date || "")
  )
  for (const purchase of sortedPurchases) {
    for (const item of purchase.items || []) {
      if (!lastBuy.has(item.product_id)) {
        lastBuy.set(item.product_id, {
          supplierId: purchase.supplier_id,
          supplierName: purchase.supplier_name,
          cost: Number(item.cost_per_unit) || 0,
        })
      }
    }
  }

  const suggestions: RestockSuggestion[] = []
  for (const product of products) {
    const sold = unitsSold.get(product.id) || 0
    const dailyVelocity = Math.round((sold / lookbackDays) * 100) / 100
    const currentStock = stockOf(product)
    const minStock = minOf(product)
    const daysOfCover = dailyVelocity > 0 ? Math.round((currentStock / dailyVelocity) * 10) / 10 : null
    const coverTarget = Math.ceil(dailyVelocity * targetCoverDays)
    const suggestedQty = Math.max(0, coverTarget - currentStock, minStock > currentStock ? minStock - currentStock : 0)

    let urgency: AiUrgency = "ok"
    if (currentStock <= 0 || (daysOfCover !== null && daysOfCover < 1)) urgency = "critical"
    else if (currentStock <= minStock || (daysOfCover !== null && daysOfCover < 3)) urgency = "urgent"
    else if (daysOfCover !== null && daysOfCover < 7) urgency = "watch"

    if (suggestedQty <= 0 && urgency === "ok") continue

    const buy = lastBuy.get(product.id)
    const unitCost = buy?.cost || Number(product.purchase_price) || 0
    const reasons: string[] = []
    if (currentStock <= 0) reasons.push("Out of stock")
    else if (currentStock <= minStock) reasons.push(`Below min stock (${minStock})`)
    if (dailyVelocity > 0) reasons.push(`Selling ${dailyVelocity}/day`)
    if (daysOfCover !== null) reasons.push(`${daysOfCover} days of cover`)
    if (!reasons.length) reasons.push("Keep 10-day cover")

    suggestions.push({
      productId: product.id,
      name: product.name,
      unit: product.unit,
      currentStock,
      minStock,
      dailyVelocity,
      daysOfCover,
      suggestedQty: Math.max(suggestedQty, urgency === "ok" ? 0 : suggestedQty),
      suggestedCost: unitCost,
      lastSupplierName: buy?.supplierName ?? null,
      lastSupplierId: buy?.supplierId ?? null,
      urgency,
      reason: reasons.join(" • "),
    })
  }

  const rank: Record<AiUrgency, number> = { critical: 0, urgent: 1, watch: 2, ok: 3 }
  return suggestions
    .filter((row) => row.suggestedQty > 0 || row.urgency === "critical" || row.urgency === "urgent")
    .sort((a, b) => rank[a.urgency] - rank[b.urgency] || b.dailyVelocity - a.dailyVelocity)
}

export function daysUntilStockout(stock: number, dailyVelocity: number) {
  if (dailyVelocity <= 0) return null
  return Math.round((stock / dailyVelocity) * 10) / 10
}

export function urgentRestockIds(suggestions: RestockSuggestion[]) {
  return suggestions
    .filter((row) => row.urgency === "critical" || row.urgency === "urgent")
    .map((row) => row.productId)
}
