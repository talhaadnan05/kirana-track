import React, { useEffect, useMemo, useState } from "react"
import { AlertTriangle, Camera, CheckCircle2, ImagePlus, Loader2, PackagePlus, RotateCcw, ScanLine, X } from "lucide-react"
import { toast } from "sonner"
import type { Product } from "@/types/product"
import type { Supplier } from "@/types/supplier"
import type { PurchasePaymentMethod } from "@/types/purchase"
import type { ReceiptExtraction } from "@/lib/ai/types"
import { warmUpOcr } from "@/lib/ai/localOcr"
import { extractReceiptFromImage, extractReceiptFromText } from "@/lib/ai/receipt"
import {
  buildBillLines,
  computeBillTotals,
  lineIsReady,
  matchSupplier,
  safeBillDate,
  type BillLine,
} from "@/lib/ai/billResolver"
import { useConfirmScannedBill } from "@/hooks/useScannedBill"
import { CameraCapture } from "./CameraCapture"
import { formatINR } from "@/lib/formatters"

interface ReceiptScanSheetProps {
  open: boolean
  onClose: () => void
  products: Product[]
  suppliers: Supplier[]
  /** Called after the purchase is saved. */
  onSaved?: (billNo: string) => void
}

const NEW = "__new__"
const SKIP = "__skip__"

const downscaleForStorage = async (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

export const ReceiptScanSheet: React.FC<ReceiptScanSheetProps> = ({ open, onClose, products, suppliers, onSaved }) => {
  const { confirm, findDuplicate, isSaving } = useConfirmScannedBill()
  const [cameraOpen, setCameraOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState<"idle" | "reading" | "review">("idle")
  const [error, setError] = useState<string | null>(null)
  const [pasted, setPasted] = useState("")
  const [extraction, setExtraction] = useState<ReceiptExtraction | null>(null)
  const [lines, setLines] = useState<BillLine[]>([])
  const [supplierChoice, setSupplierChoice] = useState<string>(NEW)
  const [newSupplierName, setNewSupplierName] = useState("")
  const [billNo, setBillNo] = useState("")
  const [billDate, setBillDate] = useState("")
  const [payment, setPayment] = useState<PurchasePaymentMethod>("credit")

  useEffect(() => {
    if (open) warmUpOcr()
  }, [open])

  useEffect(() => {
    if (!open) {
      setStage("idle")
      setExtraction(null)
      setLines([])
      setError(null)
      setPasted("")
      setBusy(false)
    }
  }, [open])

  const applyExtraction = (result: ReceiptExtraction) => {
    setExtraction(result)
    setLines(buildBillLines(result, products))
    const decision = matchSupplier(result, suppliers)
    if (decision?.kind === "existing") {
      setSupplierChoice(decision.supplierId)
      setNewSupplierName("")
    } else {
      setSupplierChoice(NEW)
      setNewSupplierName(decision?.kind === "new" ? decision.name : result.supplierName || "")
    }
    setBillNo(result.billNo || "")
    setBillDate(safeBillDate(result.purchaseDate))
    setStage("review")
  }

  const runImage = async (dataUrl: string) => {
    setCameraOpen(false)
    setBusy(true)
    setStage("reading")
    setError(null)
    try {
      const result = await extractReceiptFromImage(dataUrl, products, pasted)
      applyExtraction(result)
    } catch (err) {
      setStage("idle")
      setError(err instanceof Error ? err.message : "Could not read the bill photo")
    } finally {
      setBusy(false)
    }
  }

  const runText = async () => {
    setBusy(true)
    setStage("reading")
    setError(null)
    try {
      applyExtraction(await extractReceiptFromText(pasted, products))
    } catch (err) {
      setStage("idle")
      setError(err instanceof Error ? err.message : "Could not parse bill text")
    } finally {
      setBusy(false)
    }
  }

  const runSample = async (path: string) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(path)
      if (!res.ok) throw new Error("Could not load sample bill")
      const blob = await res.blob()
      const dataUrl = await downscaleForStorage(new File([blob], "sample"))
      await runImage(dataUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load sample bill")
      setBusy(false)
    }
  }

  const supplierId = supplierChoice === NEW ? null : supplierChoice
  const duplicate = useMemo(() => findDuplicate(supplierId, billNo), [findDuplicate, supplierId, billNo])
  const readyLines = lines.filter(lineIsReady)
  const totals = useMemo(
    () => computeBillTotals(lines, extraction ?? { total: null, subtotal: null }),
    [lines, extraction]
  )
  const newProductCount = readyLines.filter((l) => !l.matchedProductId).length
  const canSave =
    !isSaving &&
    readyLines.length > 0 &&
    (supplierChoice !== NEW || newSupplierName.trim().length > 1) &&
    !duplicate

  const patchLine = (key: string, patch: Partial<BillLine>) =>
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)))

  const save = async () => {
    try {
      const supplier =
        supplierChoice === NEW
          ? ({ kind: "new", name: newSupplierName.trim(), gstin: extraction?.gstin ?? null } as const)
          : ({
              kind: "existing",
              supplierId: supplierChoice,
              name: suppliers.find((s) => s.id === supplierChoice)?.name || "",
              reason: "manual",
            } as const)
      const result = await confirm({
        supplier,
        billNo,
        purchaseDate: billDate,
        lines,
        paymentMethod: payment,
        gstin: extraction?.gstin,
      })
      toast.success(`Bill ${result.billNo} saved`, {
        description: `${result.itemsCount} items stocked in${result.createdProducts ? ` • ${result.createdProducts} new product(s) added` : ""}`,
      })
      onSaved?.(result.billNo)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save purchase")
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[55] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-card w-full max-w-2xl max-h-[94vh] flex flex-col rounded-t-3xl sm:rounded-2xl border shadow-2xl">
        <div className="shrink-0 bg-card border-b px-4 py-3 flex items-center justify-between rounded-t-3xl">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <ScanLine className="w-4 h-4 text-primary" />
              Scan supplier bill
            </h3>
            <p className="text-[11px] text-muted-foreground">
              {stage === "review" ? "Check the details, then save in one tap." : "Photograph the bill. We read it and fill everything in."}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {stage !== "review" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setCameraOpen(true)}
                  className="flex flex-col items-center gap-1.5 py-5 rounded-2xl bg-primary text-primary-foreground text-xs font-bold disabled:opacity-50"
                >
                  <Camera className="w-6 h-6" />
                  Scan with camera
                </button>
                <label
                  className={`flex flex-col items-center gap-1.5 py-5 rounded-2xl border-2 border-dashed text-xs font-bold cursor-pointer ${busy ? "opacity-50 pointer-events-none" : ""}`}
                >
                  <ImagePlus className="w-6 h-6 text-primary" />
                  Upload bill photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={busy}
                    onChange={async (event) => {
                      const file = event.target.files?.[0]
                      event.target.value = ""
                      if (file) void runImage(await downscaleForStorage(file))
                    }}
                  />
                </label>
              </div>
              <ul className="text-[11px] text-muted-foreground list-disc pl-4 space-y-0.5">
                <li>Lay the bill flat in good light; fill the frame; avoid shadows.</li>
                <li>Auto clean-up flattens shadows, straightens tilt and crops the page before reading.</li>
              </ul>

              {stage === "reading" && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground rounded-xl border p-3">
                  <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  Cleaning image and reading the bill… usually a few seconds.
                </div>
              )}
              {error ? (
                <p className="text-xs text-destructive flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  {error}
                </p>
              ) : null}

              <details className="text-xs">
                <summary className="cursor-pointer text-muted-foreground">Paste bill text instead / try a sample</summary>
                <div className="mt-2 space-y-2">
                  <textarea
                    value={pasted}
                    onChange={(e) => setPasted(e.target.value)}
                    rows={4}
                    placeholder="Paste bill text, e.g. Maggi 24 x 11.5"
                    className="w-full text-xs border rounded-lg p-2 bg-background"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void runText()}
                      disabled={busy || !pasted.trim()}
                      className="px-3 py-1.5 rounded-lg border text-xs font-semibold disabled:opacity-50"
                    >
                      Read pasted text
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runSample("/sample-bills/arora-traders-bill.jpeg")}
                      className="px-3 py-1.5 rounded-lg border text-xs font-semibold disabled:opacity-50"
                    >
                      Try sample bill
                    </button>
                  </div>
                </div>
              </details>
            </>
          )}

          {stage === "review" && extraction && (
            <>
              {extraction.notes.slice(0, 2).map((note) => (
                <p key={note} className="text-[11px] text-amber-700">
                  {note}
                </p>
              ))}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="space-y-1 col-span-2">
                  <span className="text-muted-foreground">Supplier</span>
                  <select
                    value={supplierChoice}
                    onChange={(e) => setSupplierChoice(e.target.value)}
                    className="w-full border rounded-lg px-2 py-2 bg-background"
                  >
                    <option value={NEW}>➕ New supplier{newSupplierName ? `: ${newSupplierName}` : ""}</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  {supplierChoice === NEW && (
                    <input
                      value={newSupplierName}
                      onChange={(e) => setNewSupplierName(e.target.value)}
                      placeholder="Supplier name"
                      className="w-full border rounded-lg px-2 py-2 bg-background"
                    />
                  )}
                </label>
                <label className="space-y-1">
                  <span className="text-muted-foreground">Bill no</span>
                  <input value={billNo} onChange={(e) => setBillNo(e.target.value)} className="w-full border rounded-lg px-2 py-2 bg-background" />
                </label>
                <label className="space-y-1">
                  <span className="text-muted-foreground">Bill date</span>
                  <input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} className="w-full border rounded-lg px-2 py-2 bg-background" />
                </label>
                <div className="col-span-2 flex gap-2">
                  {(
                    [
                      ["credit", "Pay later (credit)"],
                      ["cash", "Paid cash"],
                      ["upi", "Paid UPI"],
                    ] as [PurchasePaymentMethod, string][]
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setPayment(value)}
                      className={`flex-1 py-2 rounded-lg border text-xs font-semibold ${payment === value ? "bg-primary text-primary-foreground border-primary" : ""}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {duplicate ? (
                <p className="text-xs text-destructive flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  Bill {duplicate.bill_no} from this supplier is already saved. Change the bill number if this is a different bill.
                </p>
              ) : null}

              {lines.length === 0 ? (
                <p className="text-xs text-amber-700 rounded-xl border border-amber-300 p-3">
                  No item rows were found. Retake the photo closer and flatter, or paste the bill text.
                </p>
              ) : (
                <div className="border rounded-xl overflow-hidden">
                  {lines.map((line) => (
                    <div key={line.key} className={`p-2.5 border-b last:border-0 space-y-1.5 text-xs ${line.skip ? "opacity-50" : ""}`}>
                      <div className="flex justify-between gap-2 items-start">
                        <span className="font-medium">{line.rawName}</span>
                        <span className="shrink-0">
                          {line.skip ? (
                            <span className="text-muted-foreground">Skipped</span>
                          ) : line.matchedProductId ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="w-3 h-3" />
                              {Math.round(line.confidence * 100)}%
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-primary">
                              <PackagePlus className="w-3 h-3" />
                              New product
                            </span>
                          )}
                        </span>
                      </div>
                      <select
                        value={line.skip ? SKIP : line.matchedProductId || NEW}
                        onChange={(e) => {
                          const v = e.target.value
                          if (v === SKIP) patchLine(line.key, { skip: true })
                          else if (v === NEW) patchLine(line.key, { skip: false, matchedProductId: null, createNew: true })
                          else patchLine(line.key, { skip: false, matchedProductId: v, createNew: false })
                        }}
                        className="w-full border rounded-lg px-2 py-1.5 bg-background"
                      >
                        <option value={NEW}>➕ Add as new product</option>
                        <option value={SKIP}>Skip this line</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      {!line.skip && (
                        <div className={`grid gap-2 ${line.matchedProductId ? "grid-cols-2" : "grid-cols-3"}`}>
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-muted-foreground">Qty</span>
                            <input
                              type="number"
                              min="0"
                              value={line.quantity}
                              onChange={(e) => patchLine(line.key, { quantity: Number(e.target.value) || 0 })}
                              className="w-full border rounded-lg px-2 py-1 bg-background"
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] text-muted-foreground">Cost / unit</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={line.unitCost}
                              onChange={(e) => patchLine(line.key, { unitCost: Number(e.target.value) || 0 })}
                              className="w-full border rounded-lg px-2 py-1 bg-background"
                            />
                          </label>
                          {!line.matchedProductId && (
                            <label className="space-y-0.5">
                              <span className="text-[10px] text-muted-foreground">Sell price</span>
                              <input
                                type="number"
                                min="0"
                                step="0.5"
                                value={line.newSellingPrice}
                                onChange={(e) => patchLine(line.key, { newSellingPrice: Number(e.target.value) || 0 })}
                                className="w-full border rounded-lg px-2 py-1 bg-background"
                              />
                            </label>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {lines.length > 0 && (
                <div className={`rounded-xl border p-2.5 text-xs flex justify-between gap-2 ${totals.looksConsistent ? "" : "border-amber-400 bg-amber-50 dark:bg-amber-950/30"}`}>
                  <span className="text-muted-foreground">
                    {totals.looksConsistent ? "Lines add up to the bill" : "Lines don't match the bill total — check qty / rate"}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatINR(totals.computed)}
                    {totals.billTotal != null ? ` / bill ${formatINR(totals.billTotal)}` : ""}
                  </span>
                </div>
              )}

              {extraction.rawText ? (
                <details className="text-[11px] text-muted-foreground">
                  <summary className="cursor-pointer">Show text read from photo</summary>
                  <pre className="mt-1 whitespace-pre-wrap border rounded-lg p-2 bg-muted/40 max-h-40 overflow-auto">{extraction.rawText}</pre>
                </details>
              ) : null}

              {error ? <p className="text-xs text-destructive">{error}</p> : null}
            </>
          )}
        </div>

        {stage === "review" && (
          <div className="shrink-0 border-t p-3 flex gap-2 bg-card">
            <button
              type="button"
              onClick={() => {
                setStage("idle")
                setError(null)
              }}
              className="px-3 py-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Rescan
            </button>
            <button
              type="button"
              disabled={!canSave}
              onClick={() => void save()}
              className="flex-1 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-bold disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Save purchase • {readyLines.length} item{readyLines.length === 1 ? "" : "s"} • {formatINR(totals.computed)}
              {newProductCount > 0 ? ` (+${newProductCount} new)` : ""}
            </button>
          </div>
        )}
      </div>
      {cameraOpen && (
        <CameraCapture
          title="Supplier bill"
          helper="Fill the frame with the bill, hold steady, then Capture."
          onClose={() => setCameraOpen(false)}
          onCapture={(url) => void runImage(url)}
        />
      )}
    </div>
  )
}
