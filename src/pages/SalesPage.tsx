import React, { useState, useMemo, useEffect } from "react"
import { useSearchParams } from "react-router-dom"
import { useProducts, useCreateProduct } from "@/hooks/useProducts"
import { useCustomers, useCreateSale } from "@/hooks/useSales"
import type { Product, ProductFormData } from "@/types/product"
import type { PaymentMethod, Sale } from "@/types/sale"
import { ProductPicker } from "@/components/sales/ProductPicker"
import { SalesCart, type CartLineItem } from "@/components/sales/SalesCart"
import { PrintableInvoiceModal } from "@/components/sales/PrintableInvoiceModal"
import { Loader2, ScanBarcode, Sparkles } from "lucide-react"
import { BarcodeScannerSheet } from "@/components/ai/BarcodeScannerSheet"
import {
  applyScanToCart,
  createHardwareScanBuffer,
  indexBarcodes,
  resolveScannedCode,
} from "@/lib/ai/barcode"
import { consumePendingCartAdd, subscribeAiBus } from "@/lib/ai/actionBus"
import { toast } from "sonner"

export const SalesPage: React.FC = () => {
  const [searchParams] = useSearchParams()
  const { data: products = [], isLoading: isLoadingProducts } = useProducts()
  const { data: customers = [] } = useCustomers()
  const createProduct = useCreateProduct()
  const createSale = useCreateSale()

  const [cart, setCart] = useState<CartLineItem[]>([])
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null)
  const [completedSale, setCompletedSale] = useState<Sale | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)

  // Seed sample products if inventory is empty
  useEffect(() => {
    if (products.length === 0 && !isLoadingProducts) {
      const sampleItems: ProductFormData[] = [
        {
          name: "Tata Tea Gold 500g",
          brand: "Tata",
          category: "Beverages",
          barcode: "8901058004502",
          stock_quantity: 12,
          min_stock_alert: 4,
          unit: "packet",
          purchase_price: 260,
          selling_price: 310,
          gst_rate: 5,
        },
        {
          name: "Aashirvaad Shudh Chakki Atta 5kg",
          brand: "ITC",
          category: "Groceries & Staples",
          barcode: "8901030383821",
          stock_quantity: 18,
          min_stock_alert: 5,
          unit: "packet",
          purchase_price: 210,
          selling_price: 245,
          gst_rate: 0,
        },
        {
          name: "Fortune Sunlite Sunflower Oil 1L",
          brand: "Fortune",
          category: "Groceries & Staples",
          barcode: "8906007281014",
          stock_quantity: 6,
          min_stock_alert: 8,
          unit: "litre",
          purchase_price: 135,
          selling_price: 155,
          gst_rate: 5,
        },
        {
          name: "Maggi 2-Minute Masala Noodles 70g",
          brand: "Nestle",
          category: "Snacks & Biscuits",
          barcode: "8901058862218",
          stock_quantity: 40,
          min_stock_alert: 12,
          unit: "packet",
          purchase_price: 11.5,
          selling_price: 14,
          gst_rate: 12,
        },
        {
          name: "Tata Salt Vacuum Evaporated 1kg",
          brand: "Tata",
          category: "Groceries & Staples",
          barcode: "8901058852219",
          stock_quantity: 5,
          min_stock_alert: 10,
          unit: "packet",
          purchase_price: 22,
          selling_price: 28,
          gst_rate: 0,
        },
      ]

      for (const item of sampleItems) {
        createProduct.mutate(item)
      }
    }
  }, [products.length, isLoadingProducts, createProduct])

  // Support pre-populating cart or triggering test checkout via query param
  useEffect(() => {
    if (searchParams.get("add") && products.length > 0 && cart.length === 0) {
      const target = products[0]
      if (target) {
        setCart([{ product: target, quantity: 1 }])
      }
    }

    if (
      searchParams.get("action") === "checkout" &&
      products.length > 0 &&
      cart.length === 0 &&
      !createSale.isPending &&
      !createSale.isSuccess
    ) {
      const target = products[0]
      if (target) {
        createSale.mutate({
          items: [{ product_id: target.id, quantity: 1 }],
          customer_id: null,
          payment_method: "cash",
          discount: 0,
        })
      }
    }
  }, [searchParams, products, cart.length, createSale])

  // Map of product ID -> quantity in cart for UI badges
  const cartItemQuantities = useMemo(() => {
    const map: Record<string, number> = {}
    for (const item of cart) {
      map[item.product.id] = item.quantity
    }
    return map
  }, [cart])

  const barcodeIndex = useMemo(() => indexBarcodes(products), [products])

  const handleAddToCart = (product: Product, quantity = 1) => {
    let reason: "out_of_stock" | "at_max" | undefined
    setCart((prevCart) => {
      const result = applyScanToCart(prevCart, product, quantity)
      reason = result.reason
      return result.cart
    })
    if (reason === "out_of_stock") toast.error(`"${product.name}" out of stock`)
    if (reason === "at_max") toast.error(`"${product.name}" already at available stock`)
  }

  const addByQuery = (query: string, quantity = 1) => {
    const resolved = resolveScannedCode(query, products, barcodeIndex)
    if (!resolved.ok) {
      if (resolved.reason === "out_of_stock") {
        toast.error(`"${query}" out of stock`)
      } else {
        toast.error(`No product for "${query}"`)
      }
      return
    }
    handleAddToCart(resolved.product, quantity)
    toast.success(`${quantity} × ${resolved.product.name} added`)
  }

  useEffect(() => {
    const pending = consumePendingCartAdd()
    if (pending && products.length > 0) addByQuery(pending.productQuery, pending.quantity)
    return subscribeAiBus((event) => {
      if (event.type === "add_to_cart") addByQuery(event.productQuery, event.quantity)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products.length])

  useEffect(() => {
    const buffer = createHardwareScanBuffer((code) => addByQuery(code, 1))
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === "TEXTAREA") return
      if (tag === "INPUT") {
        const type = (target as HTMLInputElement).type
        if (type === "number" || type === "password") return
      }
      const consumed = buffer.push(event.key)
      if (consumed) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, barcodeIndex])

  const handleUpdateQuantity = (productId: string, delta: number) => {
    setCart((prevCart) => {
      const existing = prevCart.find((item) => item.product.id === productId)
      if (!existing) return prevCart

      const availableStock = Number(existing.product.stock ?? existing.product.stock_quantity) || 0
      const newQty = existing.quantity + delta

      if (newQty <= 0) {
        return prevCart.filter((item) => item.product.id !== productId)
      }

      const clampedQty = Math.min(newQty, availableStock)
      return prevCart.map((item) =>
        item.product.id === productId ? { ...item, quantity: clampedQty } : item
      )
    })
  }

  const handleSetQuantity = (productId: string, quantity: number) => {
    setCart((prevCart) => {
      const existing = prevCart.find((item) => item.product.id === productId)
      if (!existing) return prevCart

      const availableStock = Number(existing.product.stock ?? existing.product.stock_quantity) || 0
      if (quantity <= 0) {
        return prevCart.filter((item) => item.product.id !== productId)
      }
      const clampedQty = Math.min(quantity, availableStock)
      return prevCart.map((item) =>
        item.product.id === productId ? { ...item, quantity: clampedQty } : item
      )
    })
  }

  const handleRemoveItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId))
  }

  const handleClearCart = () => {
    setCart([])
  }

  const handleCompleteSale = async ({
    customerId,
    paymentMethod,
    discount,
    amountPaid,
  }: {
    customerId: string | null
    paymentMethod: PaymentMethod
    discount: number
    amountPaid: number
  }) => {
    const result = await createSale.mutateAsync({
      items: cart.map((item) => ({
        product_id: item.product.id,
        quantity: item.quantity,
      })),
      customer_id: customerId,
      payment_method: paymentMethod,
      discount,
      amount_paid: amountPaid,
    })

    const customer = customers.find((c) => c.id === customerId)
    const newSaleObject: Sale = {
      id: result.sale_id,
      invoice_no: result.invoice_no,
      customer_id: customerId,
      customer_name: customer?.name || "Walk-in Customer",
      items: cart.map((item) => {
        const gstRate = Number(item.product.gst_percent ?? item.product.gst_rate) || 0
        const lineBase = Math.round(item.quantity * item.product.selling_price * 100) / 100
        const lineGst = Math.round((lineBase * gstRate / 100) * 100) / 100
        return {
          product_id: item.product.id,
          name: item.product.name,
          unit: item.product.unit,
          selling_price: item.product.selling_price,
          cost_at_sale: Number(item.product.purchase_price) || 0,
          quantity: item.quantity,
          line_base: lineBase,
          gst_percent: gstRate,
          line_gst: lineGst,
          line_total: lineBase + lineGst,
        }
      }),
      sub_total: result.sub_total,
      discount: result.discount,
      gst_amount: result.gst_amount,
      total_amount: result.total_amount,
      payment_method: paymentMethod,
      payment_status: (result.payment_status as any) || "paid",
      amount_paid: result.amount_paid,
      created_at: new Date().toISOString(),
    }

    setCompletedSale(newSaleObject)
    setCart([])
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-4">
      {/* Top Bar Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              New Sale / POS Checkout
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-primary border border-primary/20">
              <Sparkles className="w-3 h-3" />
              Atomic RPC Ready
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time stock deduction, multi-rate GST computation, and Khata ledger update.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border bg-card text-xs font-semibold"
        >
          <ScanBarcode className="w-4 h-4" />
          Scan barcode
        </button>
      </div>

      {/* Main Two-Column POS Layout */}
      {isLoadingProducts && products.length === 0 ? (
        <div className="h-[70vh] flex flex-col items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-sm">Initializing store inventory & POS register...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-[calc(100vh-10.5rem)] min-h-[600px]">
          {/* Left Column: Product Picker (7/12 cols) */}
          <div className="lg:col-span-7 h-full">
            <ProductPicker
              products={products}
              onAddToCart={handleAddToCart}
              cartItemQuantities={cartItemQuantities}
              onScanQuery={(query) => addByQuery(query, 1)}
            />
          </div>

          {/* Right Column: Cart & Checkout (5/12 cols) */}
          <div className="lg:col-span-5 h-full">
            <SalesCart
              cart={cart}
              customers={customers}
              selectedCustomerId={selectedCustomerId}
              onSelectCustomer={setSelectedCustomerId}
              onUpdateQuantity={handleUpdateQuantity}
              onSetQuantity={handleSetQuantity}
              onRemoveItem={handleRemoveItem}
              onClearCart={handleClearCart}
              onCompleteSale={handleCompleteSale}
              isSubmitting={createSale.isPending}
            />
          </div>
        </div>
      )}

      {/* Printable Invoice Sheet Dialog */}
      <PrintableInvoiceModal
        sale={completedSale}
        isOpen={!!completedSale}
        onClose={() => setCompletedSale(null)}
      />
      <BarcodeScannerSheet
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        continuous
        onDetected={(code) => addByQuery(code, 1)}
      />
    </div>
  )
}

export default SalesPage
