export type AiProviderName = "openai-compatible" | "local"

export type AiUrgency = "critical" | "urgent" | "watch" | "ok"

export type RestrictedAiAction =
  | "create_purchase"
  | "adjust_stock"
  | "change_price"
  | "delete_data"
  | "send_message"

export interface ProductMatch {
  productId: string
  name: string
  score: number
  barcode?: string | null
}

export interface ReceiptLineDraft {
  rawName: string
  quantity: number
  unitCost: number
  gstPercent?: number
  matchedProductId: string | null
  matchedName: string | null
  confidence: number
  needsNewProduct: boolean
}

export interface ReceiptExtraction {
  supplierName: string | null
  billNo: string | null
  purchaseDate: string | null
  gstin: string | null
  lines: ReceiptLineDraft[]
  subtotal: number | null
  gstAmount: number | null
  total: number | null
  source: "vision" | "ocr-text" | "local-parser"
  notes: string[]
  rawText?: string
}

export interface RestockSuggestion {
  productId: string
  name: string
  unit: string
  currentStock: number
  minStock: number
  dailyVelocity: number
  daysOfCover: number | null
  suggestedQty: number
  suggestedCost: number
  lastSupplierName: string | null
  lastSupplierId: string | null
  urgency: AiUrgency
  reason: string
}

export interface VoiceIntent {
  type:
    | "add_to_cart"
    | "query_sales_today"
    | "query_stock"
    | "query_low_stock"
    | "query_profit"
    | "query_khata"
    | "navigate"
    | "unknown"
  raw: string
  productQuery?: string
  quantity?: number
  path?: string
  requiresConfirmation: boolean
  summaryHindi: string
  summaryEnglish: string
}

export interface CopilotCitation {
  kind: "sales" | "stock" | "khata" | "purchases" | "expenses" | "analytics"
  label: string
}

export interface CopilotAnswer {
  text: string
  recommendations: string[]
  citations: CopilotCitation[]
  source: "local" | "llm"
}

export interface VisionCountDraft {
  productId: string
  name: string
  currentStock: number
  countedQty: number
  confidence: number
}

export interface SmartAnalytics {
  salesTrend: { date: string; sales: number; profit: number }[]
  marginByProduct: {
    productId: string
    name: string
    revenue: number
    cogs: number
    profit: number
    marginPercent: number
  }[]
  fastMovers: { productId: string; name: string; unitsSold: number }[]
  slowMovers: { productId: string; name: string; unitsSold: number }[]
  deadStock: { productId: string; name: string; stock: number; lastSoldAt: string | null }[]
  reorder: RestockSuggestion[]
  supplierPriceCompare: {
    productId: string
    name: string
    suppliers: { supplierId: string; supplierName: string; lastCost: number; lastDate: string }[]
  }[]
  festivalOutlook: { name: string; window: string; hint: string; categories: string[] }[]
}

export interface KhataReminder {
  customerId: string
  customerName: string
  phone: string | null
  outstanding: number
  creditLimit: number
  overdue: boolean
  whatsappText: string
  smsText: string
}

export interface AiAuditEvent {
  id: string
  createdAt: string
  action: string
  status: "suggested" | "confirmed" | "cancelled" | "blocked"
  summary: string
  payload: Record<string, unknown>
  requiresOwner: boolean
}

export interface OfflineQueuedOp {
  id: string
  kind: "purchase" | "stock_adjust"
  createdAt: string
  status: "pending" | "synced" | "failed"
  idempotencyKey: string
  payload: Record<string, unknown>
  lastError?: string
}

export interface ErpSnapshot {
  todayIso: string
  products: {
    id: string
    name: string
    brand?: string | null
    barcode?: string | null
    category: string
    unit: string
    stock: number
    minStock: number
    purchasePrice: number
    sellingPrice: number
    gst: number
  }[]
  sales: {
    id: string
    invoiceNo: string
    createdAt: string
    total: number
    profit: number
    customerName: string | null
    items: { productId: string; name: string; quantity: number; costAtSale: number; sellingPrice: number }[]
  }[]
  purchases: {
    id: string
    billNo: string
    supplierId: string
    supplierName: string
    purchaseDate: string
    total: number
    items: { productId: string; name: string; quantity: number; cost: number }[]
  }[]
  customers: {
    id: string
    name: string
    phone?: string | null
    outstanding: number
    creditLimit: number
  }[]
  suppliers: { id: string; name: string; outstanding: number }[]
  expenses: { id: string; title: string; amount: number; date: string; category: string }[]
}
