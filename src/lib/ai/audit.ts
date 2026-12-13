import { supabase } from "@/lib/supabase"
import type { AiAuditEvent } from "./types"

const STORAGE_KEY = "kiranatrack_ai_audit"

function isPlaceholderSupabase() {
  const url = import.meta.env.VITE_SUPABASE_URL || ""
  return !url || url.includes("your-project") || url.includes("placeholder-project")
}

export function readAiAudit(): AiAuditEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as AiAuditEvent[]) : []
  } catch {
    return []
  }
}

function writeAiAudit(events: AiAuditEvent[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(events.slice(0, 200)))
}

export async function logAiEvent(
  input: Omit<AiAuditEvent, "id" | "createdAt"> & { id?: string }
): Promise<AiAuditEvent> {
  const event: AiAuditEvent = {
    id: input.id || crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    action: input.action,
    status: input.status,
    summary: input.summary,
    payload: input.payload,
    requiresOwner: input.requiresOwner,
  }

  const next = [event, ...readAiAudit()]
  writeAiAudit(next)

  if (!isPlaceholderSupabase()) {
    try {
      await supabase.from("ai_audit_logs").insert({
        id: event.id,
        action: event.action,
        status: event.status,
        summary: event.summary,
        payload: event.payload,
        requires_owner: event.requiresOwner,
      })
    } catch {
      // Local audit is the source of truth when offline.
    }
  }

  return event
}
