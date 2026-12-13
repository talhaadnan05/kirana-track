import type { Product } from "@/types/product"
import type { ReceiptExtraction, ReceiptLineDraft } from "./types"
import { applyProductMatches, parseReceiptText } from "./receiptParser"
import { completeJson } from "./provider"
import { ocrPasses, tryBrowserTextDetector } from "./localOcr"

function asNumber(value: unknown) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function asString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

export async function extractReceiptFromText(text: string, products: Product[]): Promise<ReceiptExtraction> {
  const local = parseReceiptText(text, products)
  const remote = await completeJson(
    "You extract Indian kirana wholesale invoices. Return JSON only.",
    `Extract supplier, bill_no, purchase_date (YYYY-MM-DD), gstin, subtotal, gst_amount, total, and lines[{raw_name, quantity, unit_cost, gst_percent}]. Text:\n${text}`
  )
  if (!remote) return local

  const remoteLines = Array.isArray(remote.lines) ? remote.lines : []
  const lines: ReceiptLineDraft[] = remoteLines.map((line) => {
    const row = (line ?? {}) as Record<string, unknown>
    return {
      rawName: asString(row.raw_name) || asString(row.name) || "Unknown item",
      quantity: asNumber(row.quantity) || 1,
      unitCost: asNumber(row.unit_cost ?? row.cost),
      gstPercent: row.gst_percent == null ? undefined : asNumber(row.gst_percent),
      matchedProductId: null,
      matchedName: null,
      confidence: 0,
      needsNewProduct: true,
    }
  })

  return applyProductMatches(
    {
      supplierName: asString(remote.supplier) || asString(remote.supplier_name) || local.supplierName,
      billNo: asString(remote.bill_no) || local.billNo,
      purchaseDate: asString(remote.purchase_date) || local.purchaseDate,
      gstin: asString(remote.gstin) || local.gstin,
      lines: lines.length ? lines : local.lines,
      subtotal: remote.subtotal == null ? local.subtotal : asNumber(remote.subtotal),
      gstAmount: remote.gst_amount == null ? local.gstAmount : asNumber(remote.gst_amount),
      total: remote.total == null ? local.total : asNumber(remote.total),
      source: "ocr-text",
      notes: local.notes,
    },
    products
  )
}

interface LocalOcrBest {
  text: string
  pass: string
  confidence: number
}

/**
 * Runs the CV-cleaned OCR passes in order and stops at the first one that yields at least
 * two bill lines. If none do, keeps the pass that produced the most lines (or the most text).
 */
async function runLocalOcr(imageDataUrl: string, products: Product[]): Promise<LocalOcrBest> {
  let best: LocalOcrBest & { score: number } = { text: "", pass: "none", confidence: 0, score: -1 }

  const fromBrowser = await tryBrowserTextDetector(imageDataUrl)
  if (fromBrowser.trim()) {
    const lines = parseReceiptText(fromBrowser, products).lines.length
    best = { text: fromBrowser, pass: "browser-text", confidence: 80, score: lines * 1000 + fromBrowser.length / 100 }
    if (lines >= 2) return best
  }

  try {
    for await (const candidate of ocrPasses(imageDataUrl)) {
      if (!candidate.text.trim()) continue
      const lines = parseReceiptText(candidate.text, products).lines.length
      const score = lines * 1000 + candidate.confidence
      if (score > best.score) best = { ...candidate, score }
      if (lines >= 2) break
    }
  } catch {
    // OCR engine could not start (offline first run). Caller shows the paste-text fallback.
  }
  return best
}

export async function extractReceiptFromImage(
  imageDataUrl: string,
  products: Product[],
  pastedText = ""
): Promise<ReceiptExtraction> {
  let remote: Record<string, unknown> | null = null
  try {
    remote = await completeJson(
      "You OCR Indian kirana supplier invoices/receipts. Return JSON only with supplier, bill_no, purchase_date, gstin, subtotal, gst_amount, total, lines[{raw_name,quantity,unit_cost,gst_percent}]. Never invent products that are not visible.",
      "Read this invoice image and extract purchase lines.",
      imageDataUrl
    )
  } catch {
    // Cloud vision failed (offline / quota). Fall through to on-device OCR below.
    remote = null
  }

  if (remote && Array.isArray(remote.lines) && remote.lines.length > 0) {
    const remoteLines = remote.lines as unknown[]
    const lines: ReceiptLineDraft[] = remoteLines.map((line) => {
      const row = (line ?? {}) as Record<string, unknown>
      return {
        rawName: asString(row.raw_name) || asString(row.name) || "Unknown item",
        quantity: asNumber(row.quantity) || 1,
        unitCost: asNumber(row.unit_cost ?? row.cost),
        gstPercent: row.gst_percent == null ? undefined : asNumber(row.gst_percent),
        matchedProductId: null,
        matchedName: null,
        confidence: 0,
        needsNewProduct: true,
      }
    })
    return applyProductMatches(
      {
        supplierName: asString(remote.supplier) || asString(remote.supplier_name),
        billNo: asString(remote.bill_no),
        purchaseDate: asString(remote.purchase_date),
        gstin: asString(remote.gstin),
        lines,
        subtotal: remote.subtotal == null ? null : asNumber(remote.subtotal),
        gstAmount: remote.gst_amount == null ? null : asNumber(remote.gst_amount),
        total: remote.total == null ? null : asNumber(remote.total),
        source: "vision",
        notes: ["Verify every line before creating a purchase. AI never saves automatically."],
      },
      products
    )
  }

  const best = await runLocalOcr(imageDataUrl, products)
  const combined = [best.text, pastedText].filter((chunk) => chunk.trim()).join("\n")
  if (combined.trim()) {
    const parsed = await extractReceiptFromText(combined, products)
    return {
      ...parsed,
      source: best.text.trim() ? "ocr-text" : parsed.source,
      rawText: best.text.trim() || undefined,
      notes: [
        best.text.trim()
          ? `Read on this device (${best.pass}, ${Math.round(best.confidence)}% OCR confidence). Check the lines below, then confirm.`
          : "Used pasted text because the photo could not be read.",
        ...parsed.notes,
      ],
    }
  }

  return {
    supplierName: null,
    billNo: null,
    purchaseDate: null,
    gstin: null,
    lines: [],
    subtotal: null,
    gstAmount: null,
    total: null,
    source: "local-parser",
    notes: [
      "Could not read this photo. Paste invoice text (product, qty, rate) or add VITE_AI_API_KEY for cloud vision.",
    ],
  }
}
