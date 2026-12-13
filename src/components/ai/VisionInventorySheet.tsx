import React, { useState } from "react"
import { Loader2, ScanEye, X } from "lucide-react"
import type { Product } from "@/types/product"
import type { VisionCountDraft } from "@/lib/ai/types"
import { detectShelfProducts } from "@/lib/ai/vision"
import { CameraCapture } from "./CameraCapture"
import { ConfirmAiActionDialog } from "./ConfirmAiActionDialog"

interface VisionInventorySheetProps {
  open: boolean
  onClose: () => void
  products: Product[]
  onApply: (updates: { productId: string; countedQty: number }[]) => Promise<void>
}

export const VisionInventorySheet: React.FC<VisionInventorySheetProps> = ({
  open,
  onClose,
  products,
  onApply,
}) => {
  const [cameraOpen, setCameraOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<VisionCountDraft[]>([])
  const [confirmOpen, setConfirmOpen] = useState(false)

  const run = async (dataUrl: string) => {
    setCameraOpen(false)
    setBusy(true)
    setError(null)
    try {
      const detected = await detectShelfProducts(dataUrl, products)
      setDrafts(detected)
      if (detected.length === 0) {
        setError("No catalog products recognized. You can still count manually below.")
        setDrafts(
          products.slice(0, 8).map((p) => ({
            productId: p.id,
            name: p.name,
            currentStock: Number(p.stock ?? p.stock_quantity) || 0,
            countedQty: Number(p.stock ?? p.stock_quantity) || 0,
            confidence: 0,
          }))
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Vision failed")
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[55] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-card w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <ScanEye className="w-4 h-4 text-primary" />
              Vision stock count
            </h3>
            <p className="text-[11px] text-muted-foreground">Counts are drafts. Stock changes only after confirm.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3">
          <button
            type="button"
            onClick={() => setCameraOpen(true)}
            className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
          >
            Photograph shelf / counter
          </button>
          {busy && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              Matching products...
            </div>
          )}
          {error ? <p className="text-xs text-amber-700">{error}</p> : null}
          {drafts.map((draft, index) => (
            <div key={draft.productId} className="border rounded-xl p-2.5 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="font-semibold">{draft.name}</span>
                <span className="text-muted-foreground">now {draft.currentStock}</span>
              </div>
              <input
                type="number"
                min="0"
                value={draft.countedQty}
                onChange={(e) => {
                  const countedQty = Number(e.target.value) || 0
                  setDrafts((prev) => prev.map((row, i) => (i === index ? { ...row, countedQty } : row)))
                }}
                className="w-full border rounded-lg px-2 py-1 bg-background"
              />
            </div>
          ))}
          {drafts.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
            >
              Review & update stock
            </button>
          )}
        </div>
      </div>
      {cameraOpen && (
        <CameraCapture
          title="Shelf / counter photo"
          onClose={() => setCameraOpen(false)}
          onCapture={(url) => void run(url)}
        />
      )}
      <ConfirmAiActionDialog
        open={confirmOpen}
        title="Apply counted stock?"
        description="This updates on-hand quantity only for the rows you edited. It does not change prices or create purchases."
        confirmLabel="Update stock"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false)
          void onApply(drafts.map((d) => ({ productId: d.productId, countedQty: d.countedQty })))
        }}
      />
    </div>
  )
}
