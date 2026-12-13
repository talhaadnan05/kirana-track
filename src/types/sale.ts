export interface Customer {
  id: string
  user_id?: string
  name: string
  phone?: string | null
  credit_limit: number
  outstanding_balance: number
  created_at?: string
}

export interface SaleItem {
  product_id: string
  name: string
  unit: string
  selling_price: number
  cost_at_sale?: number
  quantity: number
  line_base: number
  gst_percent: number
  line_gst: number
  line_total: number
}

export type PaymentMethod = "cash" | "upi" | "credit" | "card"
export type PaymentStatus = "paid" | "partial" | "unpaid"

export interface Sale {
  id: string
  user_id?: string
  invoice_no: string
  customer_id?: string | null
  customer_name?: string | null
  items: SaleItem[]
  sub_total: number
  discount: number
  gst_amount: number
  total_amount: number
  payment_method: PaymentMethod
  payment_status: PaymentStatus
  amount_paid: number
  created_at?: string
}

export interface CreateSaleParams {
  items: {
    product_id: string
    quantity: number
  }[]
  customer_id?: string | null
  payment_method: PaymentMethod
  discount?: number
  amount_paid?: number
}

export interface CreateSaleResult {
  success: boolean
  sale_id: string
  invoice_no: string
  total_amount: number
  sub_total: number
  discount: number
  gst_amount: number
  payment_method: PaymentMethod
  payment_status: PaymentStatus
  amount_paid: number
  customer_name: string
  items_count: number
}
