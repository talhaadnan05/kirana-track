import type { OfflineQueuedOp } from "./types"

const STORAGE_KEY = "kiranatrack_ai_offline_queue"

export function readOfflineQueue(): OfflineQueuedOp[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as OfflineQueuedOp[]) : []
  } catch {
    return []
  }
}

function writeQueue(ops: OfflineQueuedOp[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(ops.slice(0, 100)))
}

export function enqueueOfflineOp(
  op: Omit<OfflineQueuedOp, "id" | "createdAt" | "status"> & { id?: string }
): OfflineQueuedOp {
  const existing = readOfflineQueue()
  const duplicate = existing.find(
    (row) => row.idempotencyKey === op.idempotencyKey && row.status !== "failed"
  )
  if (duplicate) return duplicate

  const queued: OfflineQueuedOp = {
    id: op.id || crypto.randomUUID(),
    kind: op.kind,
    createdAt: new Date().toISOString(),
    status: "pending",
    idempotencyKey: op.idempotencyKey,
    payload: op.payload,
  }
  writeQueue([queued, ...existing])
  return queued
}

export function markOfflineOp(id: string, status: OfflineQueuedOp["status"], lastError?: string) {
  writeQueue(
    readOfflineQueue().map((op) =>
      op.id === id ? { ...op, status, lastError } : op
    )
  )
}

export function pendingOfflineOps() {
  return readOfflineQueue().filter((op) => op.status === "pending")
}
