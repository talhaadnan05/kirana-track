import React, { useEffect, useState } from "react"
import { Mic, MicOff } from "lucide-react"
import { toast } from "sonner"

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((event: { results: { 0: { 0: { transcript: string } } } }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike
    webkitSpeechRecognition?: new () => SpeechRecognitionLike
  }
}

interface VoiceCommandButtonProps {
  onTranscript: (text: string) => void
  compact?: boolean
}

export const VoiceCommandButton: React.FC<VoiceCommandButtonProps> = ({
  onTranscript,
  compact = false,
}) => {
  const [listening, setListening] = useState(false)
  const [supported, setSupported] = useState(true)

  useEffect(() => {
    if (typeof window === "undefined") return
    if (!window.SpeechRecognition && !window.webkitSpeechRecognition) setSupported(false)
  }, [])

  const toggle = () => {
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Ctor) {
      toast.error("Voice not supported on this browser")
      return
    }
    const rec = new Ctor()
    rec.lang = "hi-IN"
    rec.interimResults = false
    rec.continuous = false
    rec.onresult = (event) => {
      const text = event.results[0][0].transcript
      onTranscript(text)
      setListening(false)
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => setListening(false)
    if (listening) {
      rec.stop()
      setListening(false)
      return
    }
    rec.start()
    setListening(true)
  }

  if (!supported) return null

  return (
    <button
      type="button"
      onClick={toggle}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition ${
        listening
          ? "bg-rose-600 text-white border-rose-600"
          : "bg-background hover:bg-accent"
      } ${compact ? "w-9 h-9 p-0" : "px-3 py-2"}`}
      title="Hindi / Hinglish / English voice"
    >
      {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      {compact ? null : <span>{listening ? "Listening..." : "Voice"}</span>}
    </button>
  )
}
