export type PurchasePaymentMethod = "cash" | "upi" | "card" | "bank" | "credit"
export type PurchasePaymentStatus = "paid" | "partial" | "unpaid"

export interface PurchaseItem {
  product_id: string
  name: string
  unit: string
  quantity: number
  cost_per_unit: number
  line_total: number
}

export interface Purchase {
  id: string
  user_id?: string
  bill_no: string
  supplier_id: string
  supplier_name: string
  items: PurchaseItem[]
  total_amount: number
  amount_paid: number
  payment_method: PurchasePaymentMethod
  payment_status: PurchasePaymentStatus
  purchase_date: string
  notes?: string | null
  created_at?: string
}

export interface CreatePurchaseItemInput {
  product_id: string
  quantity: number
  cost_per_unit: number
}

export interface CreatePurchaseParams {
  supplier_id: string
  bill_no?: string
  items: CreatePurchaseItemInput[]
  amount_paid?: number
  purchase_date?: string
  payment_method: PurchasePaymentMethod
  notes?: string
}

export interface CreatePurchaseResult {
  success: boolean
  purchase_id: string
  bill_no: string
  total_amount: number
  amount_paid: number
  payment_status: PurchasePaymentStatus
  supplier_name: string
  items_count: number
  unpaid_balance_added: number
}
