import { useCallback, useState } from "react"
import { useCreateProduct } from "./useProducts"
import { useCreateSupplier } from "./useSuppliers"
import { useCreatePurchase, usePurchases } from "./usePurchases"
import type { PurchasePaymentMethod } from "@/types/purchase"
import {
  lineIsReady,
  mergeDuplicateItems,
  newProductFromLine,
  safeBillDate,
  type BillLine,
  type SupplierDecision,
} from "@/lib/ai/billResolver"
import { assertOwnerConfirmation } from "@/lib/ai/safety"
import { logAiEvent } from "@/lib/ai/audit"

export interface ConfirmBillInput {
  supplier: SupplierDecision
  billNo?: string | null
  purchaseDate?: string | null
  lines: BillLine[]
  paymentMethod: PurchasePaymentMethod
  /** Defaults to 0 for credit and the full total otherwise. */
  amountPaid?: number
  gstin?: string | null
}

export interface ConfirmBillResult {
  billNo: string
  totalAmount: number
  itemsCount: number
  createdProducts: number
  createdSupplier: boolean
}

/**
 * One call that creates the supplier (if new), creates any unmatched products, then records the
 * purchase so stock and supplier balance update together. Only invoke from an explicit owner tap.
 */
export function useConfirmScannedBill() {
  const createSupplier = useCreateSupplier()
  const createProduct = useCreateProduct()
  const createPurchase = useCreatePurchase()
  const { data: purchases = [] } = usePurchases()
  const [isSaving, setIsSaving] = useState(false)

  const findDuplicate = useCallback(
    (supplierId: string | null, billNo?: string | null) => {
      const bill = (billNo || "").trim().toLowerCase()
      if (!bill || !supplierId) return null
      return purchases.find((p) => p.supplier_id === supplierId && p.bill_no.trim().toLowerCase() === bill) ?? null
    },
    [purchases]
  )

  const confirm = useCallback(
    async (input: ConfirmBillInput): Promise<ConfirmBillResult> => {
      assertOwnerConfirmation("create_purchase", true)
      const ready = input.lines.filter(lineIsReady)
      if (ready.length === 0) throw new Error("Nothing to save. Match or create at least one item.")

      setIsSaving(true)
      try {
        let supplierId: string
        let createdSupplier = false
        if (input.supplier.kind === "existing") {
          supplierId = input.supplier.supplierId
        } else {
          const supplier = await createSupplier.mutateAsync({
            name: input.supplier.name,
            phone: "",
            gstin: input.supplier.gstin || input.gstin || undefined,
          })
          supplierId = supplier.id
          createdSupplier = true
        }

        const duplicate = findDuplicate(supplierId, input.billNo)
        if (duplicate) throw new Error(`Bill ${duplicate.bill_no} from this supplier is already recorded.`)

        let createdProducts = 0
        const rawItems: { product_id: string; quantity: number; cost_per_unit: number }[] = []
        // Same unmatched name printed twice -> create the product once.
        const createdByName = new Map<string, string>()
        for (const line of ready) {
          let productId = line.matchedProductId
          if (!productId) {
            const nameKey = line.rawName.trim().toLowerCase()
            productId = createdByName.get(nameKey) ?? null
            if (!productId) {
              const product = await createProduct.mutateAsync(newProductFromLine(line))
              productId = product.id
              createdByName.set(nameKey, productId)
              createdProducts++
            }
          }
          rawItems.push({ product_id: productId, quantity: line.quantity, cost_per_unit: line.unitCost })
        }
        const items = mergeDuplicateItems(rawItems)
        const total = items.reduce((sum, item) => sum + item.quantity * item.cost_per_unit, 0)

        const amountPaid =
          input.amountPaid ?? (input.paymentMethod === "credit" ? 0 : Math.round(total * 100) / 100)

        const result = await createPurchase.mutateAsync({
          supplier_id: supplierId,
          bill_no: input.billNo?.trim() || undefined,
          purchase_date: safeBillDate(input.purchaseDate),
          items,
          payment_method: input.paymentMethod,
          amount_paid: amountPaid,
          notes: "Created from scanned bill after owner confirmation",
        })

        await logAiEvent({
          action: "create_purchase",
          status: "confirmed",
          summary: "Owner confirmed scanned invoice",
          payload: { billNo: result.bill_no, items: items.length, createdProducts, createdSupplier },
          requiresOwner: true,
        })

        return {
          billNo: result.bill_no,
          totalAmount: result.total_amount,
          itemsCount: result.items_count,
          createdProducts,
          createdSupplier,
        }
      } finally {
        setIsSaving(false)
      }
    },
    [createProduct, createPurchase, createSupplier, findDuplicate]
  )

  return { confirm, findDuplicate, isSaving }
}
