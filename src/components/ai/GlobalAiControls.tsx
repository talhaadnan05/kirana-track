import React, { useState } from "react"
import { useNavigate } from "react-router-dom"
import { useProducts } from "@/hooks/useProducts"
import { parseVoiceCommand } from "@/lib/ai/voiceParser"
import { queueCartAdd } from "@/lib/ai/actionBus"
import { logAiEvent } from "@/lib/ai/audit"
import { VoiceCommandButton } from "./VoiceCommandButton"
import { ConfirmAiActionDialog } from "./ConfirmAiActionDialog"
import type { VoiceIntent } from "@/lib/ai/types"
import { toast } from "sonner"

export const GlobalAiControls: React.FC = () => {
  const navigate = useNavigate()
  const { data: products = [] } = useProducts()
  const [pending, setPending] = useState<VoiceIntent | null>(null)

  const apply = async (intent: VoiceIntent) => {
    await logAiEvent({
      action: `voice_${intent.type}`,
      status: intent.requiresConfirmation ? "confirmed" : "suggested",
      summary: intent.summaryEnglish,
      payload: { raw: intent.raw },
      requiresOwner: intent.requiresConfirmation,
    })

    if (intent.type === "add_to_cart") {
      queueCartAdd(intent.productQuery || "", intent.quantity || 1)
      navigate("/billing")
      toast.success(intent.summaryEnglish)
      return
    }
    if (intent.type === "query_low_stock") {
      navigate("/products?lowStock=true")
      return
    }
    if (intent.type === "query_sales_today" || intent.type === "query_profit") {
      navigate("/ai")
      toast.message(intent.summaryHindi)
      return
    }
    if (intent.type === "query_stock") {
      navigate("/ai")
      toast.message(intent.summaryHindi)
      return
    }
    if (intent.type === "query_khata") {
      navigate("/khata")
      return
    }
    if (intent.type === "navigate" && intent.path) {
      navigate(intent.path)
      return
    }
    toast.message(intent.summaryEnglish)
  }

  return (
    <>
      <VoiceCommandButton
        compact
        onTranscript={(text) => {
          const intent = parseVoiceCommand(text, products)
          if (intent.requiresConfirmation) setPending(intent)
          else void apply(intent)
        }}
      />
      <ConfirmAiActionDialog
        open={!!pending}
        title={pending?.summaryHindi || "Confirm"}
        description={pending?.summaryEnglish || ""}
        confirmLabel="Do it"
        onCancel={() => {
          if (pending) {
            void logAiEvent({
              action: `voice_${pending.type}`,
              status: "cancelled",
              summary: pending.summaryEnglish,
              payload: { raw: pending.raw },
              requiresOwner: true,
            })
          }
          setPending(null)
        }}
        onConfirm={() => {
          if (pending) void apply(pending)
          setPending(null)
        }}
      />
    </>
  )
}
