export interface Supplier {
  id: string
  user_id?: string
  name: string
  phone: string
  email?: string | null
  gstin?: string | null
  address?: string | null
  outstanding_balance: number
  created_at?: string
  updated_at?: string
}

export interface SupplierFormData {
  name: string
  phone: string
  email?: string
  gstin?: string
  address?: string
}

export type SupplierPaymentMethod = "cash" | "upi" | "card" | "bank"

export interface RecordSupplierPaymentParams {
  supplier_id: string
  amount: number
  payment_method: SupplierPaymentMethod
  note?: string
}

export interface RecordSupplierPaymentResult {
  success: boolean
  supplier_id: string
  amount_paid: number
  new_balance: number
  payment_method: string
  notes?: string
}
