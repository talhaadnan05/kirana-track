import React, { useEffect, useState } from "react"
import { CircleDot } from "lucide-react"
import { pendingOfflineOps } from "@/lib/ai/offlineQueue"

export const OfflineStatusBadge: React.FC = () => {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine)
  const [queued, setQueued] = useState(0)

  useEffect(() => {
    const sync = () => {
      setOnline(navigator.onLine)
      setQueued(pendingOfflineOps().length)
    }
    window.addEventListener("online", sync)
    window.addEventListener("offline", sync)
    sync()
    const timer = window.setInterval(sync, 4000)
    return () => {
      window.removeEventListener("online", sync)
      window.removeEventListener("offline", sync)
      window.clearInterval(timer)
    }
  }, [])

  return (
    <div className="flex items-center justify-between p-2 rounded-lg bg-card border text-xs">
      <div className="flex items-center gap-2">
        <CircleDot className={`w-3.5 h-3.5 ${online ? "text-emerald-600" : "text-amber-500"}`} />
        <span className="font-medium">{online ? "Online" : "Offline-first"}</span>
      </div>
      <span className="text-[10px] text-muted-foreground font-mono">
        {queued > 0 ? `${queued} queued` : "v1.1 AI"}
      </span>
    </div>
  )
}
