import React, { useMemo, useState } from "react"
import type { Customer } from "@/types/sale"
import { buildKhataReminders, smsHref, whatsappHref } from "@/lib/ai/khataReminders"
import { formatINR } from "@/lib/formatters"
import { logAiEvent } from "@/lib/ai/audit"
import { ConfirmAiActionDialog } from "./ConfirmAiActionDialog"
import { Copy, MessageCircle } from "lucide-react"
import { toast } from "sonner"

interface KhataReminderPanelProps {
  customers: Customer[]
  shopName?: string
}

export const KhataReminderPanel: React.FC<KhataReminderPanelProps> = ({
  customers,
  shopName,
}) => {
  const reminders = useMemo(
    () => buildKhataReminders(customers, shopName),
    [customers, shopName]
  )
  const [pendingHref, setPendingHref] = useState<string | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)

  if (reminders.length === 0) {
    return (
      <div className="rounded-2xl border bg-card p-4 text-xs text-muted-foreground">
        No outstanding khata balances.
      </div>
    )
  }

  return (
    <div className="rounded-2xl border bg-card p-4 space-y-3">
      <div>
        <h3 className="text-sm font-bold">Smart khata reminders</h3>
        <p className="text-[11px] text-muted-foreground">
          Messages are generated for you. WhatsApp/SMS open only after you confirm.
        </p>
      </div>
      {reminders.map((row) => (
        <div key={row.customerId} className="border rounded-xl p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">{row.customerName}</span>
            <span className={row.overdue ? "text-rose-600 font-bold" : "text-muted-foreground"}>
              {formatINR(row.outstanding)} {row.overdue ? "overdue" : "due"}
            </span>
          </div>
          <pre className="whitespace-pre-wrap text-[11px] bg-muted/40 rounded-lg p-2 font-sans">
            {row.whatsappText}
          </pre>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border"
              onClick={async () => {
                await navigator.clipboard.writeText(row.whatsappText)
                toast.success("Reminder copied")
                await logAiEvent({
                  action: "khata_reminder_copy",
                  status: "confirmed",
                  summary: `Copied reminder for ${row.customerName}`,
                  payload: { customerId: row.customerId },
                  requiresOwner: true,
                })
              }}
            >
              <Copy className="w-3.5 h-3.5" />
              Copy
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white"
              onClick={() => {
                const href = whatsappHref(row.phone, row.whatsappText)
                if (!href) {
                  toast.error("No phone number")
                  return
                }
                setPendingHref(href)
                setPendingId(row.customerId)
              }}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border"
              onClick={() => {
                const href = smsHref(row.phone, row.smsText)
                if (!href) {
                  toast.error("No phone number")
                  return
                }
                setPendingHref(href)
                setPendingId(row.customerId)
              }}
            >
              SMS
            </button>
          </div>
        </div>
      ))}
      <ConfirmAiActionDialog
        open={!!pendingHref}
        title="Open message app?"
        description="KiranaTrack will not send the message. Your phone app will open with a draft for you to send."
        confirmLabel="Open draft"
        onCancel={() => {
          setPendingHref(null)
          setPendingId(null)
        }}
        onConfirm={() => {
          if (pendingHref) window.open(pendingHref, "_blank", "noreferrer")
          void logAiEvent({
            action: "khata_reminder_open",
            status: "confirmed",
            summary: "Owner opened reminder draft",
            payload: { customerId: pendingId },
            requiresOwner: true,
          })
          setPendingHref(null)
          setPendingId(null)
        }}
      />
    </div>
  )
}
