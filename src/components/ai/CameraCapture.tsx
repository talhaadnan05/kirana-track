import React, { useEffect, useRef, useState } from "react"
import { Camera, ImagePlus, Loader2, X } from "lucide-react"

interface CameraCaptureProps {
  title: string
  helper?: string
  onCapture: (dataUrl: string) => void
  onClose: () => void
  extra?: React.ReactNode
}

export const CameraCapture: React.FC<CameraCaptureProps> = ({
  title,
  helper,
  onCapture,
  onClose,
  extra,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(true)

  useEffect(() => {
    let cancelled = false
    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
        }
      } catch {
        if (!cancelled) setError("Camera permission blocked. Upload a photo instead.")
      } finally {
        if (!cancelled) setStarting(false)
      }
    }
    void start()
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  const snap = () => {
    const video = videoRef.current
    if (!video) return
    const canvas = document.createElement("canvas")
    canvas.width = video.videoWidth || 1280
    canvas.height = video.videoHeight || 720
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.drawImage(video, 0, 0)
    onCapture(canvas.toDataURL("image/jpeg", 0.85))
  }

  const onFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === "string") onCapture(reader.result)
    }
    reader.readAsDataURL(file)
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-card w-full max-w-lg rounded-t-3xl sm:rounded-2xl overflow-hidden border shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div>
            <h3 className="text-sm font-bold">{title}</h3>
            {helper ? <p className="text-[11px] text-muted-foreground">{helper}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="bg-black aspect-[4/3] relative">
          <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
          {starting && (
            <div className="absolute inset-0 flex items-center justify-center text-white">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          )}
        </div>
        {error ? <p className="text-xs text-amber-700 bg-amber-50 dark:bg-amber-950/40 px-4 py-2">{error}</p> : null}
        {extra}
        <div className="p-4 flex items-center gap-2">
          <button
            type="button"
            onClick={snap}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
          >
            <Camera className="w-4 h-4" />
            Capture
          </button>
          <label className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer">
            <ImagePlus className="w-4 h-4" />
            Upload
            <input type="file" accept="image/*" className="hidden" onChange={onFile} />
          </label>
        </div>
      </div>
    </div>
  )
}
