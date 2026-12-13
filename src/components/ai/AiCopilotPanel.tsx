import React, { useState } from "react"
import { Bot, Loader2, Send } from "lucide-react"
import type { CopilotAnswer, ErpSnapshot } from "@/lib/ai/types"
import { answerCopilot } from "@/lib/ai/copilot"
import { VoiceCommandButton } from "./VoiceCommandButton"
import { logAiEvent } from "@/lib/ai/audit"

interface AiCopilotPanelProps {
  snapshot: ErpSnapshot
}

export const AiCopilotPanel: React.FC<AiCopilotPanelProps> = ({ snapshot }) => {
  const [question, setQuestion] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [answer, setAnswer] = useState<CopilotAnswer | null>(null)

  const ask = async (text: string) => {
    const q = text.trim()
    if (!q) return
    setBusy(true)
    setError(null)
    try {
      const result = await answerCopilot(q, snapshot)
      setAnswer(result)
      await logAiEvent({
        action: "copilot_ask",
        status: "suggested",
        summary: q,
        payload: { source: result.source },
        requiresOwner: false,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Copilot failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold flex items-center gap-1.5">
          <Bot className="w-4 h-4 text-primary" />
          Business copilot
        </h3>
        <VoiceCommandButton onTranscript={(text) => void ask(text)} compact />
      </div>
      <p className="text-[11px] text-muted-foreground">
        Answers use live sales, stock, khata and purchases. Suggestions only — no silent writes.
      </p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void ask(question)
        }}
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Aaj ka sale? Maggi ka stock? Overdue khata?"
          className="flex-1 text-xs border rounded-lg px-3 py-2 bg-background"
        />
        <button
          type="submit"
          disabled={busy}
          className="px-3 py-2 rounded-lg bg-primary text-primary-foreground"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {["Aaj ka sale dikhao", "Low stock wale products", "Khata kitna pending hai"].map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => void ask(chip)}
            className="text-[10px] px-2 py-1 rounded-full border hover:bg-muted"
          >
            {chip}
          </button>
        ))}
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {answer && (
        <div className="rounded-xl bg-muted/40 p-3 space-y-2">
          <p className="text-xs leading-relaxed">{answer.text}</p>
          <ul className="text-[11px] text-muted-foreground list-disc pl-4 space-y-1">
            {answer.recommendations.map((rec) => (
              <li key={rec}>{rec}</li>
            ))}
          </ul>
          <p className="text-[10px] text-muted-foreground">Source: {answer.source}</p>
        </div>
      )}
    </div>
  )
}
