import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("./localOcr", () => ({
  readImageText: vi.fn(async () => ""),
  tryBrowserTextDetector: vi.fn(async () => ""),
  ocrPasses: vi.fn(async function* () {
    // no text by default
  }),
}))

import { extractJsonObject } from "./provider"
import { extractReceiptFromImage, extractReceiptFromText } from "./receipt"
import { ocrPasses } from "./localOcr"
import { applyProductMatches } from "./receiptParser"
import { buildErpSnapshot } from "./snapshot"
import { festivalOutlook, buildSmartAnalytics } from "./analytics"
import { smsHref, whatsappHref } from "./khataReminders"
import { detectShelfProducts, mergeVisionCounts } from "./vision"
import { consumePendingCartAdd, publishAiBus, queueCartAdd, subscribeAiBus } from "./actionBus"
import { enqueueOfflineOp, markOfflineOp, pendingOfflineOps, readOfflineQueue } from "./offlineQueue"
import { logAiEvent, readAiAudit } from "./audit"
import { completeJson, completeText } from "./provider"
import { tokenize } from "./matchProduct"
import { catalog, maggi } from "./testFixtures"
import type { Sale } from "@/types/sale"
import type { VisionCountDraft } from "./types"

describe("provider JSON extraction", () => {
  it("parses fenced json and plain objects", () => {
    expect(extractJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(extractJsonObject('noise {"b":2} trailing')).toEqual({ b: 2 })
    expect(extractJsonObject("not json")).toBeNull()
  })

  it("returns null for completeJson/completeText without API key", async () => {
    expect(await completeJson("sys", "user")).toBeNull()
    expect(await completeText("sys", "user")).toBeNull()
  })
})

describe("receipt extraction", () => {
  it("parses pasted invoice text without a remote model", async () => {
    const extracted = await extractReceiptFromText(
      `Supplier: Hindustan FMCG Agencies
Bill: PB-99
Maggi 2-Minute 24 x 11.5 GST 12
Total 276`,
      catalog
    )
    expect(extracted.source).toBe("local-parser")
    expect(extracted.lines[0]?.matchedProductId).toBe("maggi")
  })

  it("asks for paste when on-device OCR finds no text", async () => {
    const extracted = await extractReceiptFromImage("data:image/png;base64,xx", catalog)
    expect(extracted.lines).toHaveLength(0)
    expect(extracted.notes[0]).toMatch(/Could not read this photo/i)
  })

  it("parses on-device OCR text from a bill photo", async () => {
    vi.mocked(ocrPasses).mockImplementationOnce(async function* () {
      yield { pass: "clean-block" as const, text: "Maggi 2-Minute 10 x 11.5\nTotal 115", confidence: 90 }
    })
    const extracted = await extractReceiptFromImage("data:image/png;base64,xx", catalog)
    expect(extracted.source).toBe("ocr-text")
    expect(extracted.lines[0]?.quantity).toBe(10)
  })

  it("rematches lines against catalog", () => {
    const next = applyProductMatches(
      {
        supplierName: null,
        billNo: null,
        purchaseDate: null,
        gstin: null,
        lines: [
          {
            rawName: "Maggi noodles",
            quantity: 2,
            unitCost: 11.5,
            matchedProductId: null,
            matchedName: null,
            confidence: 0,
            needsNewProduct: true,
          },
        ],
        subtotal: null,
        gstAmount: null,
        total: null,
        source: "local-parser",
        notes: [],
      },
      catalog
    )
    expect(next.lines[0]?.matchedProductId).toBe("maggi")
  })
})

describe("ERP snapshot", () => {
  it("uses cost_at_sale for profit not current purchase price", () => {
    const sale: Sale = {
      id: "s1",
      invoice_no: "INV-1",
      items: [
        {
          product_id: maggi.id,
          name: maggi.name,
          unit: "packet",
          selling_price: 14,
          cost_at_sale: 10,
          quantity: 2,
          line_base: 28,
          gst_percent: 12,
          line_gst: 3.36,
          line_total: 31.36,
        },
      ],
      sub_total: 28,
      discount: 0,
      gst_amount: 3.36,
      total_amount: 31.36,
      payment_method: "cash",
      payment_status: "paid",
      amount_paid: 31.36,
      created_at: "2026-10-22T08:00:00.000Z",
    }
    const snap = buildErpSnapshot({
      products: catalog,
      sales: [sale],
      purchases: [],
      customers: [],
      now: new Date("2026-10-22T12:00:00.000Z"),
    })
    expect(snap.todayIso).toBe("2026-10-22")
    expect(snap.sales[0]?.profit).toBe(8)
  })
})

describe("analytics helpers", () => {
  it("returns nearby festival windows", () => {
    const oct = festivalOutlook(new Date("2026-10-22"))
    expect(oct.some((row) => row.name.includes("Diwali"))).toBe(true)
  })

  it("builds supplier price compare from purchases", () => {
    const analytics = buildSmartAnalytics({
      products: catalog,
      sales: [],
      purchases: [
        {
          id: "p1",
          bill_no: "PB-1",
          supplier_id: "sup-a",
          supplier_name: "Metro",
          items: [
            {
              product_id: maggi.id,
              name: maggi.name,
              unit: "packet",
              quantity: 10,
              cost_per_unit: 11,
              line_total: 110,
            },
          ],
          total_amount: 110,
          amount_paid: 110,
          payment_method: "cash",
          payment_status: "paid",
          purchase_date: "2026-10-01",
        },
      ],
    })
    expect(analytics.supplierPriceCompare[0]?.suppliers[0]?.lastCost).toBe(11)
  })
})

describe("khata links", () => {
  it("builds wa.me and sms hrefs and skips missing phones", () => {
    expect(whatsappHref("9876543210", "hi")).toContain("https://wa.me/919876543210")
    expect(smsHref("9876543210", "hi")).toContain("sms:9876543210")
    expect(whatsappHref(null, "hi")).toBeNull()
    expect(smsHref("", "hi")).toBeNull()
  })
})

describe("vision counts", () => {
  it("keeps the higher-confidence duplicate", () => {
    const drafts: VisionCountDraft[] = [
      { productId: "maggi", name: "Maggi", currentStock: 40, countedQty: 10, confidence: 0.4 },
      { productId: "maggi", name: "Maggi", currentStock: 40, countedQty: 12, confidence: 0.9 },
    ]
    const merged = mergeVisionCounts(drafts)
    expect(merged).toHaveLength(1)
    expect(merged[0]?.countedQty).toBe(12)
  })

  it("returns empty detections without an AI key", async () => {
    const detected = await detectShelfProducts("data:image/png;base64,xx", catalog)
    expect(detected).toEqual([])
  })
})

describe("action bus + pending cart", () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  it("publishes add_to_cart and stores a pending scan for billing", () => {
    const seen: string[] = []
    const unsub = subscribeAiBus((event) => {
      if (event.type === "add_to_cart") seen.push(`${event.quantity}:${event.productQuery}`)
    })
    queueCartAdd("8901058862218", 2)
    expect(seen).toEqual(["2:8901058862218"])
    expect(consumePendingCartAdd()).toEqual({ productQuery: "8901058862218", quantity: 2 })
    expect(consumePendingCartAdd()).toBeNull()
    unsub()
    publishAiBus({ type: "navigate", path: "/ai" })
    expect(seen).toHaveLength(1)
  })
})

describe("offline queue + audit", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it("marks pending ops synced and lists leftovers", () => {
    const op = enqueueOfflineOp({
      kind: "purchase",
      idempotencyKey: "scan-1",
      payload: { bill: "PB-1" },
    })
    expect(pendingOfflineOps()).toHaveLength(1)
    markOfflineOp(op.id, "synced")
    expect(pendingOfflineOps()).toHaveLength(0)
    expect(readOfflineQueue()[0]?.status).toBe("synced")
  })

  it("writes AI audit locally", async () => {
    const event = await logAiEvent({
      action: "create_purchase",
      status: "confirmed",
      summary: "owner approved",
      payload: { n: 1 },
      requiresOwner: true,
    })
    expect(readAiAudit()[0]?.id).toBe(event.id)
  })
})

describe("tokenize", () => {
  it("drops single-letter tokens", () => {
    expect(tokenize("Tata Salt 1 kg")).toEqual(["tata", "salt", "kg"])
  })
})

describe("receipt image uses pasted text fallback", () => {
  it("parses paste when vision is unavailable", async () => {
    const extracted = await extractReceiptFromImage(
      "data:image/png;base64,xx",
      catalog,
      "Maggi 2-Minute 10 x 11.5"
    )
    expect(extracted.lines[0]?.quantity).toBe(10)
  })
})

describe("remote provider error path", () => {
  it("does not call fetch when remote is disabled", async () => {
    const spy = vi.spyOn(globalThis, "fetch")
    await completeJson("s", "u", "data:image/png;base64,x")
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })
})
