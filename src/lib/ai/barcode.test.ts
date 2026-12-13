import { describe, expect, it } from "vitest"
import {
  applyScanToCart,
  isLikelyBarcode,
  normalizeBarcode,
  resolveScannedCode,
} from "./barcode"
import { catalog, maggi, salt, butter } from "./testFixtures"

describe("barcode scanning", () => {
  it("normalizes spaces in scanned codes", () => {
    expect(normalizeBarcode(" 8901058862218 ")).toBe("8901058862218")
  })

  it("detects EAN-13 style barcodes", () => {
    expect(isLikelyBarcode("8901058862218")).toBe(true)
    expect(isLikelyBarcode("Maggi")).toBe(false)
  })

  it("resolves Maggi by exact barcode", () => {
    const result = resolveScannedCode("8901058862218", catalog)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.product.id).toBe("maggi")
      expect(result.via).toBe("barcode")
    }
  })

  it("resolves Tata Salt by barcode with spaces", () => {
    const result = resolveScannedCode("8901 0588 52219", catalog)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.product.id).toBe("salt")
  })

  it("matches suffix barcodes used by cheaper scanners", () => {
    const result = resolveScannedCode("8862218", catalog)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.product.id).toBe("maggi")
  })

  it("returns not_found for unknown EAN", () => {
    expect(resolveScannedCode("8900000000000", catalog)).toEqual({
      ok: false,
      code: "8900000000000",
      reason: "not_found",
    })
  })

  it("blocks out-of-stock barcode hits", () => {
    const result = resolveScannedCode(butter.barcode || "", catalog)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toBe("out_of_stock")
  })

  it("falls back to name match for voice-like queries", () => {
    const result = resolveScannedCode("tata namak", catalog)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.product.id).toBe("salt")
      expect(result.via).toBe("name")
    }
  })

  it("rejects empty scans", () => {
    expect(resolveScannedCode("   ", catalog).reason).toBe("empty")
  })

  it("continuous scan increments cart until stock max", () => {
    let cart = applyScanToCart([], maggi, 1).cart
    cart = applyScanToCart(cart, maggi, 1).cart
    expect(cart[0]?.quantity).toBe(2)

    const maxed = applyScanToCart([{ product: salt, quantity: 5 }], salt, 1)
    expect(maxed.added).toBe(0)
    expect(maxed.reason).toBe("at_max")
  })

  it("does not add zero-stock products to cart", () => {
    const result = applyScanToCart([], butter, 1)
    expect(result.added).toBe(0)
    expect(result.reason).toBe("out_of_stock")
    expect(result.cart).toHaveLength(0)
  })
})
