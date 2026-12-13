import type { Product } from "@/types/product"
import type { VisionCountDraft } from "./types"
import { findBestProductMatch } from "./matchProduct"
import { completeJson } from "./provider"

export async function detectShelfProducts(
  imageDataUrl: string,
  products: Product[],
  hints = ""
): Promise<VisionCountDraft[]> {
  const remote = await completeJson(
    "Count visible packaged kirana products from a shelf/counter photo. JSON {items:[{name, counted_qty, confidence}]}. Only items you can see. Never output stock adjustments as applied.",
    `Catalog names: ${products.map((p) => p.name).join(", ")}. Extra hints: ${hints || "none"}`,
    imageDataUrl
  )

  const items = Array.isArray(remote?.items) ? remote.items : []
  const drafts: VisionCountDraft[] = []

  for (const item of items) {
    const row = (item ?? {}) as Record<string, unknown>
    const name = typeof row.name === "string" ? row.name : ""
    const match = findBestProductMatch(name, products)
    if (!match) continue
    const product = products.find((p) => p.id === match.productId)
    if (!product) continue
    drafts.push({
      productId: product.id,
      name: product.name,
      currentStock: Number(product.stock ?? product.stock_quantity) || 0,
      countedQty: Number(row.counted_qty) || 0,
      confidence: Number(row.confidence) || match.score,
    })
  }

  return drafts
}

export function mergeVisionCounts(drafts: VisionCountDraft[]) {
  const map = new Map<string, VisionCountDraft>()
  for (const draft of drafts) {
    const existing = map.get(draft.productId)
    if (!existing || draft.confidence > existing.confidence) {
      map.set(draft.productId, draft)
    }
  }
  return [...map.values()]
}
