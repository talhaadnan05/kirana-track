import type { Customer } from "@/types/sale"
import type { KhataReminder } from "./types"

export function buildKhataReminders(
  customers: Customer[],
  shopName = "Kirana Store"
): KhataReminder[] {
  return customers
    .filter((c) => Number(c.outstanding_balance) > 0)
    .sort((a, b) => Number(b.outstanding_balance) - Number(a.outstanding_balance))
    .map((customer) => {
      const outstanding = Number(customer.outstanding_balance) || 0
      const creditLimit = Number(customer.credit_limit) || 0
      const overdue = creditLimit > 0 ? outstanding >= creditLimit : outstanding > 0
      const amount = outstanding.toLocaleString("en-IN")
      const whatsappText = `Namaste ${customer.name} ji,\n\n${shopName} se ek narm yaad: aapka khata balance ₹${amount} pending hai. Jab suvidha ho, UPI ya cash se settle kar dijiye.\n\nDhanyavaad!`
      const smsText = `${shopName}: Namaste ${customer.name} ji, khata due ₹${amount}. Please pay via UPI/cash. Thank you.`
      return {
        customerId: customer.id,
        customerName: customer.name,
        phone: customer.phone ?? null,
        outstanding,
        creditLimit,
        overdue,
        whatsappText,
        smsText,
      }
    })
}

export function whatsappHref(phone: string | null, text: string) {
  const digits = (phone || "").replace(/\D/g, "")
  if (!digits) return null
  const withCountry = digits.length === 10 ? `91${digits}` : digits
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(text)}`
}

export function smsHref(phone: string | null, text: string) {
  const digits = (phone || "").replace(/\D/g, "")
  if (!digits) return null
  return `sms:${digits}?body=${encodeURIComponent(text)}`
}
