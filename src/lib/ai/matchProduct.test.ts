import { describe, expect, it } from "vitest"
import type { Product } from "@/types/product"
import { findBestProductMatch, findProductByBarcode } from "./matchProduct"

const products: Product[] = [
  {
    id: "salt",
    name: "Tata Salt Vacuum Evaporated 1kg",
    brand: "Tata",
    category: "Groceries & Staples",
    barcode: "8901058852219",
    stock_quantity: 5,
    min_stock_alert: 10,
    unit: "packet",
    purchase_price: 22,
    selling_price: 28,
    gst_rate: 0,
  },
  {
    id: "maggi",
    name: "Maggi 2-Minute Masala Noodles 70g",
    brand: "Nestle",
    category: "Snacks & Biscuits",
    barcode: "8901058862218",
    stock_quantity: 40,
    min_stock_alert: 12,
    unit: "packet",
    purchase_price: 11.5,
    selling_price: 14,
    gst_rate: 12,
  },
]

describe("product matching", () => {
  it("matches hinglish salt query", () => {
    const match = findBestProductMatch("tata namak", products)
    expect(match?.productId).toBe("salt")
  })

  it("matches maggi", () => {
    const match = findBestProductMatch("Maggi", products)
    expect(match?.productId).toBe("maggi")
  })

  it("finds barcode exactly", () => {
    expect(findProductByBarcode("8901058862218", products)?.id).toBe("maggi")
  })
})
