import React, { useCallback, useEffect, useRef, useState } from "react"
import { Flashlight, ScanBarcode, SwitchCamera, X } from "lucide-react"
import { createFrameDecoder } from "@/lib/ai/cameraDecoder"

interface BarcodeScannerSheetProps {
  open: boolean
  onClose: () => void
  onDetected: (code: string) => void
  continuous?: boolean
}

/** Same code held in front of the camera is ignored for this long (prevents +5 qty by accident). */
const SAME_CODE_COOLDOWN_MS = 1600
const SCAN_INTERVAL_MS = 90

function beep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = 1100
    gain.gain.value = 0.08
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.09)
    osc.onended = () => void ctx.close()
  } catch {
    // Sound is a nicety only.
  }
}

export const BarcodeScannerSheet: React.FC<BarcodeScannerSheetProps> = ({
  open,
  onClose,
  onDetected,
  continuous = true,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  // Keep callbacks in refs so parents passing inline functions never restart the camera.
  const onDetectedRef = useRef(onDetected)
  const onCloseRef = useRef(onClose)
  const continuousRef = useRef(continuous)
  const lastCode = useRef("")
  const lastAt = useRef(0)
  const [manual, setManual] = useState("")
  const [status, setStatus] = useState("Starting camera…")
  const [cameraOk, setCameraOk] = useState(true)
  const [facing, setFacing] = useState<"environment" | "user">("environment")
  const [torchOn, setTorchOn] = useState(false)
  const [torchAvailable, setTorchAvailable] = useState(false)
  const [flash, setFlash] = useState(false)
  const [engine, setEngine] = useState<"native" | "zxing" | null>(null)

  useEffect(() => {
    onDetectedRef.current = onDetected
    onCloseRef.current = onClose
    continuousRef.current = continuous
  }, [onDetected, onClose, continuous])

  const handleCode = useCallback((value: string) => {
    const now = Date.now()
    if (value === lastCode.current && now - lastAt.current < SAME_CODE_COOLDOWN_MS) {
      lastAt.current = now
      return false
    }
    lastCode.current = value
    lastAt.current = now
    setStatus(`Scanned ${value}`)
    setFlash(true)
    window.setTimeout(() => setFlash(false), 160)
    beep()
    navigator.vibrate?.(50)
    onDetectedRef.current(value)
    if (!continuousRef.current) onCloseRef.current()
    return true
  }, [])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    let timer: number | null = null
    setStatus("Starting camera…")
    setCameraOk(true)
    setTorchAvailable(false)
    setTorchOn(false)

    const stop = () => {
      if (timer) window.clearTimeout(timer)
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      if (videoRef.current) videoRef.current.srcObject = null
    }

    const start = async () => {
      // Load the decoder while the camera permission / stream is starting.
      const decoderPromise = createFrameDecoder()
      decoderPromise.catch(() => undefined)
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraOk(false)
        setStatus(
          window.isSecureContext
            ? "This browser cannot open the camera. Type the barcode below."
            : "Camera needs HTTPS (or localhost). Type the barcode below."
        )
        return
      }
      try {
        let stream: MediaStream
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          })
        } catch (firstError) {
          if ((firstError as DOMException)?.name === "NotAllowedError") throw firstError
          // Overconstrained / no rear camera (laptops): retry with anything.
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
        }
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        const track = stream.getVideoTracks()[0]
        try {
          const caps = track.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] }) | undefined
          setTorchAvailable(Boolean(caps?.torch))
          if (caps?.focusMode?.includes("continuous")) {
            await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] })
          }
        } catch {
          // Optional camera features.
        }

        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        video.setAttribute("playsinline", "true")
        await video.play()

        setStatus("Loading scanner…")
        const decoder = await decoderPromise
        if (cancelled) return
        setEngine(decoder.kind)
        setStatus("Point the camera at a barcode / QR")

        const loop = async () => {
          if (cancelled) return
          try {
            if (video.readyState >= 2) {
              const hit = await decoder.decode(video)
              if (hit) handleCode(hit.value)
            }
          } catch {
            // Keep scanning; some frames are empty.
          }
          if (!cancelled) timer = window.setTimeout(() => void loop(), SCAN_INTERVAL_MS)
        }
        void loop()
      } catch (err) {
        if (cancelled) return
        const name = (err as DOMException)?.name
        setCameraOk(false)
        setStatus(
          name === "NotAllowedError"
            ? "Camera permission is blocked. Allow it in the browser address bar, or type the barcode."
            : name === "NotFoundError"
              ? "No camera found. Type the barcode below."
              : name === "NotReadableError"
                ? "Camera is busy in another app. Close it and retry."
                : "Could not start the camera. Type the barcode below."
        )
      }
    }

    void start()
    return () => {
      cancelled = true
      stop()
    }
  }, [open, facing, handleCode])

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track) return
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] })
      setTorchOn((v) => !v)
    } catch {
      setTorchAvailable(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-end sm:items-center justify-center">
      <div className="bg-card w-full max-w-lg rounded-t-3xl sm:rounded-2xl overflow-hidden border shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div className="flex items-center gap-2">
            <ScanBarcode className="w-4 h-4 text-primary" />
            <div>
              <h3 className="text-sm font-bold">Scan barcode / QR</h3>
              <p className="text-[11px] text-muted-foreground">
                {continuous ? "Keeps scanning for fast billing" : "Single scan"}
                {engine ? ` • ${engine === "native" ? "device scanner" : "software scanner"}` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {torchAvailable && (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                className={`p-1.5 rounded-lg hover:bg-muted ${torchOn ? "text-amber-500" : ""}`}
                aria-label="Toggle torch"
              >
                <Flashlight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
              className="p-1.5 rounded-lg hover:bg-muted"
              aria-label="Switch camera"
            >
              <SwitchCamera className="w-4 h-4" />
            </button>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted" aria-label="Close">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="bg-black aspect-[4/3] relative">
          <video ref={videoRef} className="w-full h-full object-cover" playsInline muted autoPlay />
          {cameraOk && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div
                className={`w-[80%] h-[50%] rounded-xl border-2 transition-colors ${flash ? "border-emerald-400 bg-emerald-400/20" : "border-white/70"}`}
              />
            </div>
          )}
        </div>
        <p className="text-xs px-4 py-2 text-muted-foreground">{status}</p>
        <form
          className="px-4 pb-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const code = manual.trim()
            if (!code) return
            onDetectedRef.current(code)
            setManual("")
            if (!continuousRef.current) onCloseRef.current()
          }}
        >
          <input
            value={manual}
            inputMode="numeric"
            onChange={(e) => {
              const next = e.target.value
              setManual(next)
              const code = next.replace(/\s/g, "")
              if (/^\d{13,14}$/.test(code)) {
                onDetectedRef.current(code)
                setManual("")
                if (!continuousRef.current) onCloseRef.current()
              }
            }}
            placeholder="Or type / USB-scan barcode"
            className="flex-1 text-xs border rounded-lg px-3 py-2 bg-background"
          />
          <button type="submit" className="px-3 py-2 text-xs rounded-lg bg-primary text-primary-foreground font-semibold">
            Add
          </button>
        </form>
      </div>
    </div>
  )
}
