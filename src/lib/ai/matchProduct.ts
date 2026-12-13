import type { Product } from "@/types/product"
import type { ProductMatch } from "./types"

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

const HINGLISH_ALIASES: Record<string, string[]> = {
  salt: ["namak", "tata salt", "tata namak"],
  maggi: ["maggi", "noodles", "maggie"],
  atta: ["aata", "wheat flour", "aashirvaad"],
  oil: ["tel", "sunflower", "fortune"],
  tea: ["chai", "tata tea"],
  butter: ["makhan", "amul"],
}

export function tokenize(value: string) {
  return normalize(value)
    .split(" ")
    .filter((token) => token.length > 1)
}

export function scoreProductMatch(query: string, product: Product): number {
  const q = normalize(query)
  if (!q) return 0

  const barcode = (product.barcode || "").replace(/\s/g, "")
  if (barcode && (q === barcode.toLowerCase() || q.includes(barcode.toLowerCase()))) {
    return 1
  }

  const name = normalize(product.name)
  const brand = normalize(product.brand || "")
  if (name === q || `${brand} ${name}`.trim() === q) return 0.98
  if (name.includes(q) || q.includes(name)) return 0.9

  const queryTokens = tokenize(q)
  const hayTokens = new Set([...tokenize(name), ...tokenize(brand), ...tokenize(product.category)])
  let hits = 0
  for (const token of queryTokens) {
    if (hayTokens.has(token)) hits += 1
    for (const [key, aliases] of Object.entries(HINGLISH_ALIASES)) {
      if (aliases.includes(token) && (hayTokens.has(key) || name.includes(key))) hits += 1
    }
  }
  if (queryTokens.length === 0) return 0
  return Math.min(0.88, hits / queryTokens.length)
}

export function findBestProductMatch(query: string, products: Product[]): ProductMatch | null {
  let best: ProductMatch | null = null
  for (const product of products) {
    const score = scoreProductMatch(query, product)
    if (!best || score > best.score) {
      best = {
        productId: product.id,
        name: product.name,
        score,
        barcode: product.barcode,
      }
    }
  }
  if (!best || best.score < 0.35) return null
  return best
}

export function findProductByBarcode(barcode: string, products: Product[]) {
  const code = barcode.replace(/\s/g, "")
  if (!code) return null
  return (
    products.find((p) => (p.barcode || "").replace(/\s/g, "") === code) ??
    products.find((p) => (p.barcode || "").replace(/\s/g, "").endsWith(code)) ??
    null
  )
}
