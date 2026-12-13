import type { Product } from "@/types/product"
import type { VoiceIntent } from "./types"
import { findBestProductMatch } from "./matchProduct"

const DEVANAGARI_DIGITS: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
}

const WORD_QTY: Record<string, number> = {
  ek: 1,
  one: 1,
  do: 2,
  two: 2,
  teen: 3,
  three: 3,
  char: 4,
  four: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  six: 6,
  saat: 7,
  seven: 7,
  aath: 8,
  eight: 8,
  nau: 9,
  nine: 9,
  das: 10,
  ten: 10,
}

function normalizeVoice(raw: string) {
  return raw
    .toLowerCase()
    .replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] || d)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function extractQuantity(text: string) {
  const digit = text.match(/(\d+(?:\.\d+)?)/)
  if (digit) return Number(digit[1])
  for (const [word, qty] of Object.entries(WORD_QTY)) {
    if (new RegExp(`\\b${word}\\b`, "i").test(text)) return qty
  }
  return 1
}

export function parseVoiceCommand(raw: string, products: Product[] = []): VoiceIntent {
  const text = normalizeVoice(raw)

  if (!text) {
    return {
      type: "unknown",
      raw,
      requiresConfirmation: false,
      summaryHindi: "Kuch samajh nahi aaya",
      summaryEnglish: "Could not understand that command",
    }
  }

  if (/(aaj ka sale|today'?s? sale|aaj ki sale|sales today)/.test(text)) {
    return {
      type: "query_sales_today",
      raw,
      requiresConfirmation: false,
      summaryHindi: "Aaj ki sale dikhani hai",
      summaryEnglish: "Show today's sales",
    }
  }

  if (/(low stock|kam stock|khatm hone wale|stock khatam)/.test(text)) {
    return {
      type: "query_low_stock",
      raw,
      requiresConfirmation: false,
      summaryHindi: "Low stock products dikhane hain",
      summaryEnglish: "Show low-stock products",
    }
  }

  if (/(profit|faida|margin)/.test(text)) {
    return {
      type: "query_profit",
      raw,
      requiresConfirmation: false,
      summaryHindi: "Aaj ka profit dikhana hai",
      summaryEnglish: "Show profit",
    }
  }

  if (/(khata|udhaar|udhar|credit)/.test(text) && !/add/.test(text)) {
    return {
      type: "query_khata",
      raw,
      requiresConfirmation: false,
      path: "/khata",
      summaryHindi: "Khata ledger kholna hai",
      summaryEnglish: "Open khata ledger",
    }
  }

  if (/(billing|pos|naya bill)/.test(text)) {
    return {
      type: "navigate",
      raw,
      path: "/billing",
      requiresConfirmation: false,
      summaryHindi: "Billing kholna hai",
      summaryEnglish: "Open billing",
    }
  }

  const stockMatch = text.match(/(.+?)\s+(?:ka|ki)?\s*stock/)
  if (stockMatch || /kitna (hai|he)|stock kitna/.test(text)) {
    const productQuery = (stockMatch?.[1] || text.replace(/ka stock.*|kitna.*|stock/g, "")).trim()
    return {
      type: "query_stock",
      raw,
      productQuery,
      requiresConfirmation: false,
      summaryHindi: `${productQuery} ka stock check`,
      summaryEnglish: `Check stock for ${productQuery}`,
    }
  }

  if (/(add karo|adda karo|cart|bill mein|bech do|add)/.test(text)) {
    const cleaned = text
      .replace(/\b(add karo|adda karo|cart mein|bill mein|add|karo|packet|packets|pcs|piece|pkt)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim()
    const quantity = extractQuantity(text)
    const productQuery = cleaned.replace(/\d+(?:\.\d+)?/g, " ").replace(/\s+/g, " ").trim()
    const match = findBestProductMatch(productQuery, products)
    return {
      type: "add_to_cart",
      raw,
      productQuery: match?.name || productQuery,
      quantity,
      requiresConfirmation: true,
      summaryHindi: `${quantity} × ${match?.name || productQuery} cart mein add?`,
      summaryEnglish: `Add ${quantity} × ${match?.name || productQuery} to cart?`,
    }
  }

  return {
    type: "unknown",
    raw,
    requiresConfirmation: false,
    summaryHindi: "Command samajh nahi aayi",
    summaryEnglish: "Unknown voice command",
  }
}
