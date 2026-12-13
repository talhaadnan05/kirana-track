import type { CopilotAnswer, ErpSnapshot } from "./types"
import { findBestProductMatch } from "./matchProduct"
import { completeJson } from "./provider"
import { buildRestockSuggestions } from "./restock"
import type { Product } from "@/types/product"

function inr(amount: number) {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`
}

function todaySales(snapshot: ErpSnapshot) {
  return snapshot.sales.filter((s) => s.createdAt.slice(0, 10) === snapshot.todayIso)
}

export function answerCopilotLocal(question: string, snapshot: ErpSnapshot): CopilotAnswer {
  const q = question.toLowerCase()
  const salesToday = todaySales(snapshot)
  const salesTotal = salesToday.reduce((sum, s) => sum + s.total, 0)
  const profitToday = salesToday.reduce((sum, s) => sum + s.profit, 0)
  const outstanding = snapshot.customers.reduce((sum, c) => sum + c.outstanding, 0)
  const low = snapshot.products.filter((p) => p.stock <= p.minStock)
  const productsAsCatalog: Product[] = snapshot.products.map((p) => ({
    id: p.id,
    name: p.name,
    brand: p.brand,
    category: p.category,
    barcode: p.barcode,
    stock_quantity: p.stock,
    min_stock_alert: p.minStock,
    unit: p.unit,
    purchase_price: p.purchasePrice,
    selling_price: p.sellingPrice,
    gst_rate: p.gst,
  }))

  if (/(sale|sales|aaj)/.test(q) && /(today|aaj|kitn)/.test(q)) {
    return {
      text: `Aaj ki sale ${inr(salesTotal)} hai (${salesToday.length} bills). Gross profit snapshot ${inr(profitToday)} (cost_at_sale se).`,
      recommendations:
        salesTotal === 0
          ? ["POS khol ke pehla bill banao.", "Slow morning? UPI offer ya combo pack try karo."]
          : ["High movers ko billing counter ke paas rakho.", "Khata dues ka follow-up shaam tak karo."],
      citations: [{ kind: "sales", label: `${salesToday.length} invoices today` }],
      source: "local",
    }
  }

  if (/(profit|margin|faida)/.test(q)) {
    return {
      text: `Aaj ka estimated gross profit ${inr(profitToday)} hai. Ye selling price minus cost_at_sale se nikla hai, current purchase price se nahi.`,
      recommendations: [
        "Low-margin fast movers par 1-2 rupee na girao.",
        "Dead stock discount se cash unlock karo, price list silently mat badlo.",
      ],
      citations: [{ kind: "sales", label: "cost_at_sale profit" }],
      source: "local",
    }
  }

  if (/(khata|udh|credit|pending)/.test(q)) {
    const top = [...snapshot.customers].sort((a, b) => b.outstanding - a.outstanding).slice(0, 3)
    const names = top
      .filter((c) => c.outstanding > 0)
      .map((c) => `${c.name} ${inr(c.outstanding)}`)
      .join(", ")
    return {
      text: `Total khata outstanding ${inr(outstanding)}. Top dues: ${names || "koi bada due nahi"}.`,
      recommendations: [
        "AI polite reminder generate karo, WhatsApp owner confirm karke hi bheje.",
        "Limit cross customers par naya udhaar rok do.",
      ],
      citations: [{ kind: "khata", label: "customer outstanding" }],
      source: "local",
    }
  }

  if (/(low stock|kam stock|reorder|khatm)/.test(q)) {
    const names = low.map((p) => `${p.name} (${p.stock} ${p.unit})`).join(", ")
    return {
      text: `Low stock: ${names || "abhi koi item min stock ke neeche nahi"}.`,
      recommendations: [
        "Smart Restock suggestion approve karke purchase banao.",
        "Critical items ko aaj hi supplier se confirm karo.",
      ],
      citations: [{ kind: "stock", label: `${low.length} low-stock SKUs` }],
      source: "local",
    }
  }

  if (/(stock|kitna)/.test(q)) {
    const match = findBestProductMatch(question, productsAsCatalog)
    if (match) {
      const product = snapshot.products.find((p) => p.id === match.productId)
      if (product) {
        return {
          text: `${product.name} ka stock ${product.stock} ${product.unit} hai (min ${product.minStock}).`,
          recommendations:
            product.stock <= product.minStock
              ? ["Isko restock list mein daalo — purchase tabhi banega jab aap approve karoge."]
              : ["Stock theek hai, velocity dekh ke cover days maintain karo."],
          citations: [{ kind: "stock", label: product.name }],
          source: "local",
        }
      }
    }
  }

  if (/(purchase|supplier|wholesale)/.test(q)) {
    const recent = snapshot.purchases.slice(0, 3)
    const text = recent.map((p) => `${p.billNo} ${p.supplierName} ${inr(p.total)}`).join("; ")
    return {
      text: `Last purchases: ${text || "koi purchase record nahi"}.`,
      recommendations: ["Naya purchase AI scan ya Smart Restock se banao, auto-save nahi hota."],
      citations: [{ kind: "purchases", label: "purchase history" }],
      source: "local",
    }
  }

  const restock = buildRestockSuggestions({
    products: productsAsCatalog,
    sales: snapshot.sales.map((s) => ({
      id: s.id,
      invoice_no: s.invoiceNo,
      items: s.items.map((i) => ({
        product_id: i.productId,
        name: i.name,
        unit: "pcs",
        selling_price: i.sellingPrice,
        quantity: i.quantity,
        line_base: i.sellingPrice * i.quantity,
        gst_percent: 0,
        line_gst: 0,
        line_total: i.sellingPrice * i.quantity,
        cost_at_sale: i.costAtSale,
      })),
      sub_total: s.total,
      discount: 0,
      gst_amount: 0,
      total_amount: s.total,
      payment_method: "cash",
      payment_status: "paid",
      amount_paid: s.total,
      created_at: s.createdAt,
    })),
    purchases: snapshot.purchases.map((p) => ({
      id: p.id,
      bill_no: p.billNo,
      supplier_id: p.supplierId,
      supplier_name: p.supplierName,
      items: p.items.map((i) => ({
        product_id: i.productId,
        name: i.name,
        unit: "pcs",
        quantity: i.quantity,
        cost_per_unit: i.cost,
        line_total: i.cost * i.quantity,
      })),
      total_amount: p.total,
      amount_paid: p.total,
      payment_method: "cash",
      payment_status: "paid",
      purchase_date: p.purchaseDate,
    })),
  })

  const topUrgent = restock.filter((r) => r.urgency === "critical" || r.urgency === "urgent").slice(0, 3)
  return {
    text: `Store snapshot: aaj sale ${inr(salesTotal)}, profit ${inr(profitToday)}, khata ${inr(outstanding)}, low-stock ${low.length} items.`,
    recommendations: [
      topUrgent.length
        ? `Pehle ye restock dekho: ${topUrgent.map((r) => r.name).join(", ")}.`
        : "Inventory cover theek lag raha hai.",
      "Sawal specific poocho: Maggi ka stock, aaj ki sale, overdue khata.",
    ],
    citations: [{ kind: "analytics", label: "live ERP snapshot" }],
    source: "local",
  }
}

export async function answerCopilot(question: string, snapshot: ErpSnapshot): Promise<CopilotAnswer> {
  const local = answerCopilotLocal(question, snapshot)
  const compact = {
    today: snapshot.todayIso,
    salesToday: todaySales(snapshot).reduce((s, x) => s + x.total, 0),
    profitToday: todaySales(snapshot).reduce((s, x) => s + x.profit, 0),
    lowStock: snapshot.products.filter((p) => p.stock <= p.minStock).map((p) => `${p.name}:${p.stock}`),
    khata: snapshot.customers.filter((c) => c.outstanding > 0).map((c) => `${c.name}:${c.outstanding}`),
    products: snapshot.products.slice(0, 40).map((p) => `${p.name}:${p.stock}`),
  }
  const remote = await completeJson(
    "You are KiranaTrack copilot for an Indian kirana store. Use only provided snapshot numbers. Hindi/Hinglish friendly, actionable. JSON {text, recommendations: string[]}. Never tell the owner you already changed stock, prices, or sent WhatsApp.",
    `Question: ${question}\nSnapshot: ${JSON.stringify(compact)}`
  )
  if (!remote) return local
  const recs = Array.isArray(remote.recommendations)
    ? remote.recommendations.filter((x): x is string => typeof x === "string")
    : local.recommendations
  return {
    text: typeof remote.text === "string" ? remote.text : local.text,
    recommendations: recs.length ? recs : local.recommendations,
    citations: local.citations,
    source: "llm",
  }
}
