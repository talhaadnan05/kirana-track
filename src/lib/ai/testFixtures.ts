import type { Product } from "@/types/product"

export const maggi: Product = {
  id: "maggi",
  name: "Maggi 2-Minute Masala Noodles 70g",
  brand: "Nestle",
  category: "Snacks & Biscuits",
  barcode: "8901058862218",
  stock_quantity: 40,
  stock: 40,
  min_stock_alert: 12,
  unit: "packet",
  purchase_price: 11.5,
  selling_price: 14,
  gst_rate: 12,
}

export const salt: Product = {
  id: "salt",
  name: "Tata Salt Vacuum Evaporated 1kg",
  brand: "Tata",
  category: "Groceries & Staples",
  barcode: "8901058852219",
  stock_quantity: 5,
  stock: 5,
  min_stock_alert: 10,
  unit: "packet",
  purchase_price: 22,
  selling_price: 28,
  gst_rate: 0,
}

export const butter: Product = {
  id: "butter",
  name: "Amul Butter Pasteurised 100g",
  brand: "Amul",
  category: "Dairy & Bakery",
  barcode: "8901262010052",
  stock_quantity: 0,
  stock: 0,
  min_stock_alert: 5,
  unit: "piece",
  purchase_price: 50,
  selling_price: 58,
  gst_rate: 12,
}

export const catalog = [maggi, salt, butter]
