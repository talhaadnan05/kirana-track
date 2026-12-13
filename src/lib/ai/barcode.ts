import type { Product } from "@/types/product"
import { findBestProductMatch, findProductByBarcode } from "./matchProduct"

export interface CartLine {
  product: Product
  quantity: number
}

export type BarcodeScanResult =
  | { ok: true; product: Product; code: string; via: "barcode" | "name" }
  | { ok: false; code: string; reason: "empty" | "not_found" | "out_of_stock" }

export function normalizeBarcode(raw: string) {
  return raw.replace(/\s/g, "").trim()
}

export function isLikelyBarcode(raw: string) {
  const code = normalizeBarcode(raw)
  return /^\d{8,14}$/.test(code)
}

export function indexBarcodes(products: Product[]) {
  const exact = new Map<string, Product>()
  for (const product of products) {
    const code = normalizeBarcode(product.barcode || "")
    if (code) exact.set(code, product)
  }
  return exact
}

export function lookupBarcode(raw: string, products: Product[], index?: Map<string, Product>) {
  const code = normalizeBarcode(raw)
  if (!code) return null
  return index?.get(code) || findProductByBarcode(code, products)
}

export function createHardwareScanBuffer(
  onCode: (code: string) => void,
  options?: { maxGapMs?: number; minDigits?: number }
) {
  let buffer = ""
  let lastAt = 0
  const maxGapMs = options?.maxGapMs ?? 40
  const minDigits = options?.minDigits ?? 8

  return {
    push(key: string) {
      const now = Date.now()
      if (now - lastAt > maxGapMs) buffer = ""
      lastAt = now

      if (key === "Enter") {
        const code = buffer
        buffer = ""
        if (code.length >= minDigits && /^\d+$/.test(code)) {
          onCode(code)
          return true
        }
        return false
      }

      if (/^\d$/.test(key)) {
        buffer += key
        if (buffer.length >= 13) {
          const code = buffer
          buffer = ""
          onCode(code)
          return true
        }
        return false
      }

      buffer = ""
      return false
    },
    peek() {
      return buffer
    },
  }
}

export function resolveScannedCode(
  raw: string,
  products: Product[],
  index?: Map<string, Product>
): BarcodeScanResult {
  const code = normalizeBarcode(raw)
  if (!code) return { ok: false, code: "", reason: "empty" }

  const byBarcode = lookupBarcode(code, products, index)
  if (byBarcode) {
    const stock = Number(byBarcode.stock ?? byBarcode.stock_quantity) || 0
    if (stock <= 0) return { ok: false, code, reason: "out_of_stock" }
    return { ok: true, product: byBarcode, code, via: "barcode" }
  }

  if (isLikelyBarcode(code)) {
    return { ok: false, code, reason: "not_found" }
  }

  const match = findBestProductMatch(raw.trim(), products)
  const product = match ? products.find((p) => p.id === match.productId) : undefined
  if (!product) return { ok: false, code, reason: "not_found" }
  const stock = Number(product.stock ?? product.stock_quantity) || 0
  if (stock <= 0) return { ok: false, code, reason: "out_of_stock" }
  return { ok: true, product, code, via: "name" }
}

export function applyScanToCart(
  cart: CartLine[],
  product: Product,
  quantity = 1
): { cart: CartLine[]; added: number; reason?: "out_of_stock" | "at_max" } {
  const available = Number(product.stock ?? product.stock_quantity) || 0
  if (available <= 0) return { cart, added: 0, reason: "out_of_stock" }

  const addBy = Math.max(1, quantity)
  const existingIndex = cart.findIndex((item) => item.product.id === product.id)
  if (existingIndex === -1) {
    const qty = Math.min(available, addBy)
    return { cart: [...cart, { product, quantity: qty }], added: qty }
  }

  const current = cart[existingIndex].quantity
  if (current >= available) return { cart, added: 0, reason: "at_max" }
  const nextQty = Math.min(available, current + addBy)
  const next = [...cart]
  next[existingIndex] = { ...next[existingIndex], quantity: nextQty }
  return { cart: next, added: nextQty - current }
}
