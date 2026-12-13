import React, { useMemo, useState } from "react"
import type { Product } from "@/types/product"
import type { Purchase } from "@/types/purchase"
import type { Sale } from "@/types/sale"
import type { Supplier } from "@/types/supplier"
import { buildRestockSuggestions } from "@/lib/ai/restock"
import { formatINR } from "@/lib/formatters"
import { AlertTriangle, Sparkles } from "lucide-react"
import { ConfirmAiActionDialog } from "./ConfirmAiActionDialog"

interface RestockSuggestionsPanelProps {
  products: Product[]
  sales: Sale[]
  purchases: Purchase[]
  suppliers: Supplier[]
  onApprove: (payload: {
    supplierId: string
    items: { product_id: string; quantity: number; cost_per_unit: number }[]
    notes: string
  }) => Promise<void>
  compact?: boolean
}

const tone: Record<string, string> = {
  critical: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  urgent: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  watch: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  ok: "bg-muted text-muted-foreground",
}

export const RestockSuggestionsPanel: React.FC<RestockSuggestionsPanelProps> = ({
  products,
  sales,
  purchases,
  suppliers,
  onApprove,
  compact = false,
}) => {
  const suggestions = useMemo(
    () => buildRestockSuggestions({ products, sales, purchases }),
    [products, sales, purchases]
  )
  const urgent = useMemo(
    () => suggestions.filter((row) => row.urgency === "critical" || row.urgency === "urgent"),
    [suggestions]
  )
  const defaultSelected = useMemo(
    () => Object.fromEntries(urgent.map((row) => [row.productId, true])),
    [urgent]
  )
  const [selected, setSelected] = useState<Record<string, boolean> | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const effectiveSelected = selected ?? defaultSelected
  const chosen = suggestions.filter((row) => effectiveSelected[row.productId])
  const supplierId =
    chosen.find((row) => row.lastSupplierId)?.lastSupplierId || suppliers[0]?.id || ""

  const approve = async () => {
    if (!supplierId || chosen.length === 0) return
    setBusy(true)
    try {
      await onApprove({
        supplierId,
        items: chosen.map((row) => ({
          product_id: row.productId,
          quantity: Math.max(1, row.suggestedQty),
          cost_per_unit: row.suggestedCost,
        })),
        notes: "AI smart restock — owner approved",
      })
      setSelected({})
      setConfirmOpen(false)
    } finally {
      setBusy(false)
    }
  }

  const list = compact ? suggestions.slice(0, 5) : suggestions

  return (
    <div className="rounded-2xl border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-primary" />
            Smart restock
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Velocity + min stock. Purchase is created only after you approve.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {urgent.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelected(defaultSelected)
                setConfirmOpen(true)
              }}
              className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold"
            >
              Approve urgent ({urgent.length})
            </button>
          )}
          {chosen.length > 0 && chosen.length !== urgent.length && (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="px-3 py-1.5 rounded-lg border text-[11px] font-semibold"
            >
              Approve {chosen.length}
            </button>
          )}
        </div>
      </div>
      {list.length === 0 ? (
        <p className="text-xs text-muted-foreground">No urgent restock right now.</p>
      ) : (
        <div className="space-y-2">
          {list.map((row) => (
            <label
              key={row.productId}
              className="flex items-start gap-2 p-2.5 rounded-xl border hover:bg-muted/30 text-xs"
            >
              <input
                type="checkbox"
                checked={!!effectiveSelected[row.productId]}
                onChange={(e) =>
                  setSelected((prev) => ({
                    ...(prev ?? defaultSelected),
                    [row.productId]: e.target.checked,
                  }))
                }
                className="mt-0.5"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{row.name}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${tone[row.urgency]}`}>
                    {row.urgency}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Stock {row.currentStock} {row.unit} • buy {row.suggestedQty} @ {formatINR(row.suggestedCost)}
                </p>
                <p className="text-[11px] text-muted-foreground">{row.reason}</p>
              </div>
            </label>
          ))}
        </div>
      )}
      {suggestions.some((s) => s.urgency === "critical") && (
        <p className="text-[11px] text-rose-700 flex items-center gap-1">
          <AlertTriangle className="w-3 h-3" />
          Critical items can stock out today.
        </p>
      )}
      <ConfirmAiActionDialog
        open={confirmOpen}
        title="Create suggested purchase?"
        description={`${chosen.length} items will go through the existing create_purchase path (stock +, cost snapshot). Nothing is sent to the supplier.`}
        confirmLabel="Create purchase"
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void approve()}
      />
    </div>
  )
}
