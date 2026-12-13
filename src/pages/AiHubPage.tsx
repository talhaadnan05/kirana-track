import React, { useMemo, useState } from "react"
import { Sparkles } from "lucide-react"
import { useProducts, useUpdateProduct } from "@/hooks/useProducts"
import { useCustomers, useSales } from "@/hooks/useSales"
import { usePurchases, useCreatePurchase } from "@/hooks/usePurchases"
import { useSuppliers } from "@/hooks/useSuppliers"
import { useExpenses } from "@/hooks/useExpenses"
import { useProfile } from "@/hooks/useProfile"
import { buildErpSnapshot } from "@/lib/ai/snapshot"
import { logAiEvent } from "@/lib/ai/audit"
import { assertOwnerConfirmation } from "@/lib/ai/safety"
import { getAiConfig } from "@/lib/ai/config"
import {
  AiCopilotPanel,
  RestockSuggestionsPanel,
  SmartAnalyticsPanel,
  KhataReminderPanel,
  VisionInventorySheet,
  ReceiptScanSheet,
} from "@/components/ai"
import { toast } from "sonner"

type Tab = "copilot" | "restock" | "analytics" | "khata" | "tools"

export const AiHubPage: React.FC = () => {
  const { data: products = [] } = useProducts()
  const { data: sales = [] } = useSales()
  const { data: purchases = [] } = usePurchases()
  const { data: customers = [] } = useCustomers()
  const { data: suppliers = [] } = useSuppliers()
  const { data: expenses = [] } = useExpenses()
  const { data: profile } = useProfile()
  const createPurchase = useCreatePurchase()
  const updateProduct = useUpdateProduct()
  const [tab, setTab] = useState<Tab>("copilot")
  const [visionOpen, setVisionOpen] = useState(false)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const config = getAiConfig()

  const snapshot = useMemo(
    () =>
      buildErpSnapshot({
        products,
        sales,
        purchases,
        customers,
        suppliers,
        expenses,
      }),
    [products, sales, purchases, customers, suppliers, expenses]
  )

  const tabs: { id: Tab; label: string }[] = [
    { id: "copilot", label: "Copilot" },
    { id: "restock", label: "Restock" },
    { id: "analytics", label: "Analytics" },
    { id: "khata", label: "Khata AI" },
    { id: "tools", label: "Camera" },
  ]

  return (
    <div className="max-w-5xl mx-auto space-y-4 pb-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-primary" />
          AI layer
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Suggestions on top of the existing POS. Manual billing, purchases and khata still work the same.
        </p>
        <p className="text-[11px] text-muted-foreground mt-1">
          Provider: {config.provider}
          {config.isRemoteEnabled
            ? " (cloud vision + LLM on)"
            : " (on-device OCR + rules; optional VITE_AI_API_KEY for stronger vision)"}
        </p>
      </div>

      <div className="flex gap-1 overflow-x-auto">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              tab === item.id ? "bg-primary text-primary-foreground" : "border bg-card"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "copilot" && <AiCopilotPanel snapshot={snapshot} />}
      {tab === "restock" && (
        <RestockSuggestionsPanel
          products={products}
          sales={sales}
          purchases={purchases}
          suppliers={suppliers}
          onApprove={async (payload) => {
            assertOwnerConfirmation("create_purchase", true)
            await createPurchase.mutateAsync({
              supplier_id: payload.supplierId,
              items: payload.items,
              payment_method: "credit",
              amount_paid: 0,
              notes: payload.notes,
            })
            await logAiEvent({
              action: "create_purchase",
              status: "confirmed",
              summary: "Owner approved smart restock purchase",
              payload: { count: payload.items.length },
              requiresOwner: true,
            })
          }}
        />
      )}
      {tab === "analytics" && (
        <SmartAnalyticsPanel products={products} sales={sales} purchases={purchases} />
      )}
      {tab === "khata" && (
        <KhataReminderPanel
          customers={customers}
          shopName={profile?.shop_name || "Kirana Store"}
        />
      )}
      {tab === "tools" && (
        <div className="rounded-2xl border bg-card p-4 space-y-3">
          <p className="text-xs text-muted-foreground">
            Camera tools also sit on Billing (barcode) and Purchases (invoice scan).
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setReceiptOpen(true)}
              className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
            >
              Scan supplier bill
            </button>
            <button
              type="button"
              onClick={() => setVisionOpen(true)}
              className="px-3 py-2 rounded-lg border text-xs font-semibold"
            >
              Vision stock count
            </button>
          </div>
        </div>
      )}

      <ReceiptScanSheet
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        products={products}
        suppliers={suppliers}
      />
      <VisionInventorySheet
        open={visionOpen}
        onClose={() => setVisionOpen(false)}
        products={products}
        onApply={async (updates) => {
          assertOwnerConfirmation("adjust_stock", true)
          for (const row of updates) {
            const product = products.find((p) => p.id === row.productId)
            if (!product) continue
            await updateProduct.mutateAsync({
              id: row.productId,
              formData: {
                stock_quantity: row.countedQty,
              },
            })
          }
          await logAiEvent({
            action: "adjust_stock",
            status: "confirmed",
            summary: "Owner confirmed vision stock count",
            payload: { rows: updates.length },
            requiresOwner: true,
          })
          toast.success("Stock updated from confirmed count")
          setVisionOpen(false)
        }}
      />
    </div>
  )
}

export default AiHubPage
