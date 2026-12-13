import type { Product } from "@/types/product"
import type { Purchase } from "@/types/purchase"
import type { Customer, Sale } from "@/types/sale"
import type { Supplier } from "@/types/supplier"
import type { Expense } from "@/types/expense"
import type { ErpSnapshot } from "./types"

function saleProfit(sale: Sale) {
  return (sale.items || []).reduce((sum, item) => {
    const cost = Number(item.cost_at_sale ?? 0) * Number(item.quantity || 0)
    const revenue = Number(item.line_base ?? item.selling_price * item.quantity) || 0
    return sum + (revenue - cost)
  }, 0)
}

export function buildErpSnapshot(input: {
  products: Product[]
  sales: Sale[]
  purchases: Purchase[]
  customers: Customer[]
  suppliers?: Supplier[]
  expenses?: Expense[]
  now?: Date
}): ErpSnapshot {
  const now = input.now ?? new Date()
  return {
    todayIso: now.toISOString().slice(0, 10),
    products: input.products.map((p) => ({
      id: p.id,
      name: p.name,
      brand: p.brand,
      barcode: p.barcode,
      category: p.category,
      unit: p.unit,
      stock: Number(p.stock ?? p.stock_quantity) || 0,
      minStock: Number(p.low_stock_threshold ?? p.min_stock_alert) || 0,
      purchasePrice: Number(p.purchase_price) || 0,
      sellingPrice: Number(p.selling_price) || 0,
      gst: Number(p.gst_percent ?? p.gst_rate) || 0,
    })),
    sales: input.sales.map((s) => ({
      id: s.id,
      invoiceNo: s.invoice_no,
      createdAt: s.created_at || "",
      total: Number(s.total_amount) || 0,
      profit: saleProfit(s),
      customerName: s.customer_name ?? null,
      items: (s.items || []).map((item) => ({
        productId: item.product_id,
        name: item.name,
        quantity: Number(item.quantity) || 0,
        costAtSale: Number(item.cost_at_sale) || 0,
        sellingPrice: Number(item.selling_price) || 0,
      })),
    })),
    purchases: input.purchases.map((p) => ({
      id: p.id,
      billNo: p.bill_no,
      supplierId: p.supplier_id,
      supplierName: p.supplier_name,
      purchaseDate: p.purchase_date,
      total: Number(p.total_amount) || 0,
      items: (p.items || []).map((item) => ({
        productId: item.product_id,
        name: item.name,
        quantity: Number(item.quantity) || 0,
        cost: Number(item.cost_per_unit) || 0,
      })),
    })),
    customers: input.customers.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      outstanding: Number(c.outstanding_balance) || 0,
      creditLimit: Number(c.credit_limit) || 0,
    })),
    suppliers: (input.suppliers || []).map((s) => ({
      id: s.id,
      name: s.name,
      outstanding: Number(s.outstanding_balance) || 0,
    })),
    expenses: (input.expenses || []).map((e) => ({
      id: e.id,
      title: e.title,
      amount: Number(e.amount) || 0,
      date: e.expense_date,
      category: e.category,
    })),
  }
}
