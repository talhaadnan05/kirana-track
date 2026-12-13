export type AiBusEvent =
  | { type: "add_to_cart"; productQuery: string; quantity: number }
  | { type: "focus_low_stock" }
  | { type: "navigate"; path: string }

type Handler = (event: AiBusEvent) => void

const listeners = new Set<Handler>()

export function subscribeAiBus(handler: Handler) {
  listeners.add(handler)
  return () => {
    listeners.delete(handler)
  }
}

export function publishAiBus(event: AiBusEvent) {
  for (const handler of listeners) handler(event)
}

const PENDING_CART_KEY = "kiranatrack_pending_cart"

export function queueCartAdd(productQuery: string, quantity: number) {
  try {
    sessionStorage.setItem(PENDING_CART_KEY, JSON.stringify({ productQuery, quantity }))
  } catch {
    // ignore
  }
  publishAiBus({ type: "add_to_cart", productQuery, quantity })
}

export function consumePendingCartAdd(): { productQuery: string; quantity: number } | null {
  try {
    const raw = sessionStorage.getItem(PENDING_CART_KEY)
    if (!raw) return null
    sessionStorage.removeItem(PENDING_CART_KEY)
    return JSON.parse(raw) as { productQuery: string; quantity: number }
  } catch {
    return null
  }
}
