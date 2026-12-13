import type { AiProviderName } from "./types"

export function getAiConfig() {
  const apiKey = (import.meta.env.VITE_AI_API_KEY || "").trim()
  const baseUrl = (import.meta.env.VITE_AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "")
  const model = import.meta.env.VITE_AI_MODEL || "gpt-4o-mini"
  const provider: AiProviderName = apiKey ? "openai-compatible" : "local"
  return { apiKey, baseUrl, model, provider, isRemoteEnabled: Boolean(apiKey) }
}

export function isBrowserOnline() {
  if (typeof navigator === "undefined") return true
  return navigator.onLine
}
