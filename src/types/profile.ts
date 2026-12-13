export interface StoreProfile {
  id?: string
  shop_name: string
  owner_name: string
  phone: string
  address: string
  gstin?: string
  created_at?: string
  updated_at?: string
}

export interface StoreProfileFormData {
  shop_name: string
  owner_name: string
  phone: string
  address: string
  gstin?: string
}

export type AppTheme = "light" | "dark" | "system"

export interface AppPreferences {
  theme: AppTheme
  currency: "INR"
  dateFormat: "dd MMM yyyy"
}
