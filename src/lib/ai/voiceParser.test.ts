import { describe, expect, it } from "vitest"
import type { Product } from "@/types/product"
import { parseVoiceCommand } from "./voiceParser"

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
]

describe("voice parser", () => {
  it("parses hinglish add to cart", () => {
    const intent = parseVoiceCommand("Tata salt 5 packet add karo", products)
    expect(intent.type).toBe("add_to_cart")
    expect(intent.quantity).toBe(5)
    expect(intent.requiresConfirmation).toBe(true)
    expect(intent.productQuery).toMatch(/Tata Salt/i)
  })

  it("parses today sales", () => {
    expect(parseVoiceCommand("Aaj ka sale dikhao").type).toBe("query_sales_today")
  })

  it("parses stock query", () => {
    const intent = parseVoiceCommand("Maggi ka stock kitna hai?")
    expect(intent.type).toBe("query_stock")
    expect(intent.productQuery?.toLowerCase()).toContain("maggi")
  })

  it("parses low stock", () => {
    expect(parseVoiceCommand("Low stock wale products dikhao").type).toBe("query_low_stock")
  })
})
