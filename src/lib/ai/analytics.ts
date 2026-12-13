import type { Product } from "@/types/product"
import type { Purchase } from "@/types/purchase"
import type { Sale } from "@/types/sale"
import type { SmartAnalytics } from "./types"
import { buildRestockSuggestions } from "./restock"

function isoDay(value: string | undefined) {
  return (value || "").slice(0, 10)
}

export function festivalOutlook(now = new Date()) {
  const month = now.getMonth() + 1
  const items = [
    {
      name: "Diwali / Dhanteras",
      window: "Oct–Nov",
      hint: "Dry fruits, pooja items, sweets packing, ghee demand spike. 10-day extra cover.",
      categories: ["Pooja & Others", "Groceries & Staples", "Snacks & Biscuits"],
      months: [10, 11],
    },
    {
      name: "Holi",
      window: "Feb–Mar",
      hint: "Colors, snacks, cold drinks. Avoid overbuying colors leftover.",
      categories: ["Snacks & Biscuits", "Beverages"],
      months: [2, 3],
    },
    {
      name: "Ramzan / Eid",
      window: "Lunar — watch local dates",
      hint: "Dates, sewaiyan, oil, maida. Evening rush billing — keep Maggi/oil cover.",
      categories: ["Groceries & Staples", "Dairy & Bakery"],
      months: [2, 3, 4],
    },
    {
      name: "Summer peak",
      window: "Apr–Jun",
      hint: "Cold drinks, ice cream, water. Fast expiry — small frequent purchases.",
      categories: ["Beverages", "Dairy & Bakery"],
      months: [4, 5, 6],
    },
    {
      name: "Monsoon",
      window: "Jul–Sep",
      hint: "Namkeen, tea, biscuits up; damp-sensitive stock down.",
      categories: ["Beverages", "Snacks & Biscuits"],
      months: [7, 8, 9],
    },
  ]
  return items
    .filter((item) => item.months.includes(month) || item.months.includes(month + 1) || item.months.includes(month - 1))
    .map(({ name, window, hint, categories }) => ({ name, window, hint, categories }))
}

export function buildSmartAnalytics(input: {
  products: Product[]
  sales: Sale[]
  purchases: Purchase[]
  now?: Date
}): SmartAnalytics {
  const now = input.now ?? new Date()
  const days: { date: string; sales: number; profit: number }[] = []
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    days.push({ date: d.toISOString().slice(0, 10), sales: 0, profit: 0 })
  }
  const byDay = new Map(days.map((d) => [d.date, d]))
  const units = new Map<string, { name: string; units: number; revenue: number; cogs: number }>()

  for (const product of input.products) {
    units.set(product.id, { name: product.name, units: 0, revenue: 0, cogs: 0 })
  }

  const lastSold = new Map<string, string>()
  for (const sale of input.sales) {
    const day = isoDay(sale.created_at)
    const bucket = byDay.get(day)
    const profit = (sale.items || []).reduce((sum, item) => {
      const qty = Number(item.quantity) || 0
      const rev = Number(item.line_base ?? item.selling_price * qty) || 0
      const cost = Number(item.cost_at_sale ?? 0) * qty
      const row = units.get(item.product_id) || {
        name: item.name,
        units: 0,
        revenue: 0,
        cogs: 0,
      }
      row.units += qty
      row.revenue += rev
      row.cogs += cost
      row.name = item.name
      units.set(item.product_id, row)
      if (sale.created_at) lastSold.set(item.product_id, sale.created_at)
      return sum + (rev - cost)
    }, 0)
    if (bucket) {
      bucket.sales += Number(sale.total_amount) || 0
      bucket.profit += profit
    }
  }

  const marginByProduct = [...units.entries()]
    .map(([productId, row]) => ({
      productId,
      name: row.name,
      revenue: Math.round(row.revenue * 100) / 100,
      cogs: Math.round(row.cogs * 100) / 100,
      profit: Math.round((row.revenue - row.cogs) * 100) / 100,
      marginPercent: row.revenue > 0 ? Math.round(((row.revenue - row.cogs) / row.revenue) * 1000) / 10 : 0,
    }))
    .filter((row) => row.revenue > 0)
    .sort((a, b) => b.profit - a.profit)

  const movers = [...units.entries()]
    .map(([productId, row]) => ({ productId, name: row.name, unitsSold: row.units }))
    .sort((a, b) => b.unitsSold - a.unitsSold)

  const deadStock = input.products
    .filter((p) => {
      const stock = Number(p.stock ?? p.stock_quantity) || 0
      const sold = units.get(p.id)?.units || 0
      return stock > 0 && sold === 0
    })
    .map((p) => ({
      productId: p.id,
      name: p.name,
      stock: Number(p.stock ?? p.stock_quantity) || 0,
      lastSoldAt: lastSold.get(p.id) ?? null,
    }))

  const supplierMap = new Map<
    string,
    { productId: string; name: string; suppliers: { supplierId: string; supplierName: string; lastCost: number; lastDate: string }[] }
  >()
  for (const purchase of input.purchases) {
    for (const item of purchase.items || []) {
      const current = supplierMap.get(item.product_id) || {
        productId: item.product_id,
        name: item.name,
        suppliers: [],
      }
      const existing = current.suppliers.find((s) => s.supplierId === purchase.supplier_id)
      if (!existing) {
        current.suppliers.push({
          supplierId: purchase.supplier_id,
          supplierName: purchase.supplier_name,
          lastCost: Number(item.cost_per_unit) || 0,
          lastDate: purchase.purchase_date,
        })
      } else if (purchase.purchase_date >= existing.lastDate) {
        existing.lastCost = Number(item.cost_per_unit) || 0
        existing.lastDate = purchase.purchase_date
      }
      supplierMap.set(item.product_id, current)
    }
  }

  return {
    salesTrend: days,
    marginByProduct: marginByProduct.slice(0, 12),
    fastMovers: movers.filter((m) => m.unitsSold > 0).slice(0, 8),
    slowMovers: movers.filter((m) => m.unitsSold > 0).slice(-8).reverse(),
    deadStock,
    reorder: buildRestockSuggestions({
      products: input.products,
      sales: input.sales,
      purchases: input.purchases,
      now,
    }),
    supplierPriceCompare: [...supplierMap.values()].filter((row) => row.suppliers.length > 0),
    festivalOutlook: festivalOutlook(now),
  }
}
