import { describe, expect, it } from "vitest"
import type { Product } from "@/types/product"
import { parseReceiptText } from "./receiptParser"

const products: Product[] = [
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

describe("receipt parser", () => {
  it("extracts supplier, bill and matched lines", () => {
    const text = `
Supplier: Hindustan FMCG Agencies
Bill: PB-20261022-0099
GSTIN: 27AAPFU0939F1ZV
Maggi 2-Minute 24 x 11.5 GST 12
Total 276
`
    const extracted = parseReceiptText(text, products)
    expect(extracted.billNo).toBe("PB-20261022-0099")
    expect(extracted.lines[0]?.matchedProductId).toBe("maggi")
    expect(extracted.lines[0]?.quantity).toBe(24)
    expect(extracted.total).toBe(276)
  })

  it("parses a GST tax-invoice table from Tesseract output", () => {
    const text = `
Seller Details:
a Bill No : AT/2025/0148
Arora Traders
il : 22-06-2025
GSTIN: 23ABCDE1234F1Z5 BiliDete "eee
Sr. No. Item Description HSN/SAC Qty Rate (%) Amount (2)
1 Laptop Bag (15.6 inch) 4202 | 5 1,200.00 6,000.00
2 Wireless Mouse 8471 10 450.00 4,500.00
g USB 32GB Flash Drive 8523 20 300.00 6,000.00
4 Notebook (A5) 4820 50 60.00 3,000.00
5 Ball Pen (Blue) 9608 100 15.00 1,500.00
Sub Total = 21,000.00
CGST (9%) = 1,890.00
SGST (9%) = 1,890.00
Grand Total = 24,780.00
`
    const extracted = parseReceiptText(text, products)
    expect(extracted.supplierName).toMatch(/Arora Traders/i)
    expect(extracted.billNo).toBe("AT/2025/0148")
    expect(extracted.gstin).toBe("23ABCDE1234F1Z5")
    expect(extracted.lines.map((l) => [l.rawName, l.quantity, l.unitCost])).toEqual([
      ["Laptop Bag (15.6 inch)", 5, 1200],
      ["Wireless Mouse", 10, 450],
      ["USB 32GB Flash Drive", 20, 300],
      ["Notebook (A5)", 50, 60],
      ["Ball Pen (Blue)", 100, 15],
    ])
    expect(extracted.subtotal).toBe(21000)
    expect(extracted.gstAmount).toBe(3780)
    expect(extracted.total).toBe(24780)
  })

  it("parses GST rows even when OCR drops rupee decimals", () => {
    const extracted = parseReceiptText(
      `1 Laptop Bag (15.6 inch) 4202 5 1200 6000
2 Wireless Mouse 8471 10 450 4500`,
      products
    )
    expect(extracted.lines.map((l) => [l.rawName, l.quantity, l.unitCost])).toEqual([
      ["Laptop Bag (15.6 inch)", 5, 1200],
      ["Wireless Mouse", 10, 450],
    ])
  })
})

describe("bill dates and units", () => {
  it("normalises Indian date formats", async () => {
    const { normalizeBillDate } = await import("./receiptParser")
    expect(normalizeBillDate("22-06-2025")).toBe("2025-06-22")
    expect(normalizeBillDate("5/7/25")).toBe("2025-07-05")
    expect(normalizeBillDate("2025-06-22")).toBe("2025-06-22")
    expect(normalizeBillDate("31/02/2025")).toBeNull()
    expect(normalizeBillDate("hello")).toBeNull()
  })

  it("reads rows that carry unit words", () => {
    const extracted = parseReceiptText(`Bill Date : 22-06-2025\nMaggi Noodles 70g 24 pcs 11.50 276.00`, products)
    expect(extracted.purchaseDate).toBe("2025-06-22")
    expect(extracted.lines[0]?.quantity).toBe(24)
    expect(extracted.lines[0]?.unitCost).toBe(11.5)
    expect(extracted.lines[0]?.matchedProductId).toBe("maggi")
  })
})
