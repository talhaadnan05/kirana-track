import type { Product } from "@/types/product"
import type { ReceiptExtraction, ReceiptLineDraft } from "./types"
import { findBestProductMatch } from "./matchProduct"

const LINE_RE =
  /^(.+?)\s+(\d+(?:\.\d+)?)\s*[x×*]\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)(?:\s*(?:gst|tax)\s*(\d{1,2})%?)?$/i

const SKIP_ITEM =
  /item description|hsn\/?sac|seller details|buyer details|amount in words|bank details|thank you|authorised|authorized|purchase bill|tax invoice|mode of payment|payment terms|purchase order|quality products|email:|phone:|shop no|madhya pradesh|rupees |ifsc:|a\/c no|branch:|sunrise complex|industrial area|for arora|bill no|bill date|gstin/i

export function cleanOcrText(rawText: string) {
  return rawText
    .replace(/\r/g, "")
    .replace(/[|_[\]~`'"‘’]+/g, " ")
    .replace(/[–—]+/g, "-")
    .replace(/(\d)\s*[xX×*]\s*(\d)/g, "$1 x $2")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
}

const UNIT_TOKEN = /^(pcs?|pkts?|nos?|kgs?|ltrs?|box(?:es)?|ctn|cases?|bags?|packs?|dz|doz)\.?$/i

/** Turns 22-06-2025, 22/6/25, 2025-06-22 into yyyy-MM-dd; null when it is not a real date. */
export function normalizeBillDate(raw: string | null | undefined): string | null {
  if (!raw) return null
  const text = raw.trim()
  let y: number
  let m: number
  let d: number
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  const dmy = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/)
  if (iso) {
    y = Number(iso[1])
    m = Number(iso[2])
    d = Number(iso[3])
  } else if (dmy) {
    d = Number(dmy[1])
    m = Number(dmy[2])
    y = Number(dmy[3])
    if (y < 100) y += 2000
  } else {
    return null
  }
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
}

function parseMoney(value: string | undefined) {
  if (!value) return null
  const matches = value.replace(/,/g, "").match(/\d+(?:\.\d+)?/g)
  if (!matches?.length) return null
  const n = Number(matches[matches.length - 1])
  return Number.isFinite(n) ? n : null
}

function tokenNumber(token: string) {
  const t = token.replace(/^(?:₹|rs\.?|inr)/i, "").replace(/[=,]/g, "").trim()
  if (!/^\d+(?:\.\d+)?$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

function pushDraft(drafts: ReceiptLineDraft[], rawName: string, quantity: number, unitCost: number, gstPercent: number | undefined, products: Product[]) {
  const name = rawName.replace(/^[-*.]+\s*/, "").replace(/\s+/g, " ").trim()
  if (!name || !/[a-z]/i.test(name) || quantity <= 0 || unitCost < 0) return
  if (SKIP_ITEM.test(name) || /^(sub\s*total|grand\s*total|cgst|sgst|igst|total)$/i.test(name)) return
  const match = findBestProductMatch(name, products)
  drafts.push({
    rawName: name,
    quantity,
    unitCost,
    gstPercent,
    matchedProductId: match?.productId ?? null,
    matchedName: match?.name ?? null,
    confidence: match?.score ?? 0,
    needsNewProduct: !match,
  })
}

function parseGstTableLine(line: string, products: Product[]): ReceiptLineDraft | null {
  if (SKIP_ITEM.test(line)) return null
  const lower = line.toLowerCase()
  if (/^(sub\s*total|grand\s*total|cgst|sgst|igst|total)\b/.test(lower)) return null

  const rawTokens = line.split(" ").filter(Boolean)
  // Drop unit words that sit inside the trailing qty/rate/amount run ("10 pcs 210.00 2,100.00").
  let runStart = rawTokens.length
  while (runStart > 0 && (tokenNumber(rawTokens[runStart - 1]) != null || UNIT_TOKEN.test(rawTokens[runStart - 1]))) runStart--
  const tokens = rawTokens.filter((token, index) => !(index >= runStart && index > 0 && UNIT_TOKEN.test(token)))
  if (tokens.length < 3) return null

  const nums = tokens
    .map((token, index) => ({ index, value: tokenNumber(token) }))
    .filter((row): row is { index: number; value: number } => row.value != null)
  if (nums.length < 2) return null

  const pick = (): { qty: number; rate: number; nameEnd: number } | null => {
    const tail = nums.slice(-4)
    if (tail.length >= 3) {
      const amount = tail[tail.length - 1]
      const rate = tail[tail.length - 2]
      const qty = tail[tail.length - 3]
      const computed = qty.value * rate.value
      if (qty.value > 0 && qty.value <= 100000 && rate.value > 0 && Math.abs(computed - amount.value) <= Math.max(1, amount.value * 0.08)) {
        return { qty: qty.value, rate: rate.value, nameEnd: qty.index }
      }
    }
    if (tail.length >= 2) {
      const rate = tail[tail.length - 1]
      const qty = tail[tail.length - 2]
      if (qty.value > 0 && qty.value <= 10000 && rate.value >= 1 && qty.index > 0) {
        return { qty: qty.value, rate: rate.value, nameEnd: qty.index }
      }
    }
    return null
  }

  const found = pick()
  if (!found) return null

  let nameTokens = tokens.slice(0, found.nameEnd)
  if (nameTokens[0] && (/^\d{1,3}$/.test(nameTokens[0]) || /^[a-z]$/i.test(nameTokens[0]))) {
    nameTokens = nameTokens.slice(1)
  }
  if (nameTokens.length && /^\d{4,8}$/.test(nameTokens[nameTokens.length - 1])) {
    nameTokens = nameTokens.slice(0, -1)
  }

  const drafts: ReceiptLineDraft[] = []
  pushDraft(drafts, nameTokens.join(" ").trim(), found.qty, found.rate, undefined, products)
  return drafts[0] ?? null
}

export function parseReceiptText(rawText: string, products: Product[]): ReceiptExtraction {
  const lines = cleanOcrText(rawText).split("\n")

  let supplierName: string | null = null
  let billNo: string | null = null
  let purchaseDate: string | null = null
  let gstin: string | null = null
  let total: number | null = null
  let subtotal: number | null = null
  let gstAmount: number | null = null
  let takeNextAsSupplier = false
  const drafts: ReceiptLineDraft[] = []
  const notes: string[] = []

  for (const line of lines) {
    const lower = line.toLowerCase()
    if (/seller details/.test(lower)) {
      takeNextAsSupplier = true
      continue
    }
    if (
      takeNextAsSupplier &&
      /[a-z]/i.test(line) &&
      !/gstin|bill\s*(no|number|date)|invoice|purchase order|phone|email|shop no/i.test(line)
    ) {
      supplierName = line.replace(/^(supplier|from|vendor|seller)\s*[:-]/i, "").trim()
      takeNextAsSupplier = false
    }
    if (!supplierName && /supplier|from|vendor|wholesaler|agency|metro|hindustan/i.test(line)) {
      supplierName = line.replace(/^(supplier|from|vendor)\s*[:-]/i, "").trim()
    }
    if (!supplierName && /^[A-Z][A-Z0-9 .&'-]{6,}$/.test(line) && !/PURCHASE BILL|TAX INVOICE/.test(line)) {
      supplierName = line
    }
    if (!billNo) {
      const billMatch = line.match(/(?:bill|invoice|inv)\s*(?:no|number|#)?[:\s.-]*([A-Z0-9][A-Z0-9\-/]*)/i)
      if (billMatch && !/^(no|number)$/i.test(billMatch[1])) billNo = billMatch[1]
    }
    if (!gstin) {
      const gstMatch = line.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/i)
      if (gstMatch) gstin = gstMatch[0].toUpperCase()
    }
    if (!purchaseDate) {
      const dateMatch = line.match(/(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})/)
      if (dateMatch) purchaseDate = normalizeBillDate(dateMatch[1]) ?? null
    }
    if (/grand\s*total/.test(lower) || /^total\b/.test(lower)) total = parseMoney(line) ?? total
    if (lower.includes("subtotal") || lower.includes("sub total")) subtotal = parseMoney(line)
    if (/\b(cgst|sgst|igst)\b/.test(lower) || /\bgst\s*(amount|total)\b/.test(lower)) {
      const part = parseMoney(line)
      if (part != null) gstAmount = (gstAmount ?? 0) + part
    }

    const itemMatch = line.match(LINE_RE)
    if (itemMatch) {
      pushDraft(drafts, itemMatch[1], Number(itemMatch[2]), Number(itemMatch[3]), itemMatch[4] ? Number(itemMatch[4]) : undefined, products)
      continue
    }

    const tableItem = parseGstTableLine(line, products)
    if (tableItem) drafts.push(tableItem)
  }

  if (drafts.length === 0) {
    notes.push("No line items detected. Edit the verification table before saving.")
  }

  const computed = drafts.reduce((sum, line) => sum + line.quantity * line.unitCost, 0)
  if (total == null && computed > 0) total = Math.round(computed * 100) / 100

  return {
    supplierName,
    billNo,
    purchaseDate,
    gstin,
    lines: drafts,
    subtotal,
    gstAmount,
    total,
    source: "local-parser",
    notes,
  }
}

export function applyProductMatches(extraction: ReceiptExtraction, products: Product[]): ReceiptExtraction {
  return {
    ...extraction,
    lines: extraction.lines.map((line) => {
      const match = findBestProductMatch(line.rawName, products)
      return {
        ...line,
        matchedProductId: match?.productId ?? null,
        matchedName: match?.name ?? null,
        confidence: match?.score ?? 0,
        needsNewProduct: !match,
      }
    }),
  }
}
