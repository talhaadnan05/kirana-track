import { getAiConfig } from "./config"

export interface ChatMessage {
  role: "system" | "user" | "assistant"
  content: string | Array<{ type: "text" | "image_url"; text?: string; image_url?: { url: string } }>
}

async function completeRemote(messages: ChatMessage[]): Promise<string> {
  const { apiKey, baseUrl, model } = getAiConfig()
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages,
    }),
  })

  if (!response.ok) {
    const body = await response.text()
    throw new Error(`AI provider error (${response.status}): ${body.slice(0, 180)}`)
  }

  const json = (await response.json()) as {
    choices?: { message?: { content?: string } }[]
  }
  return json.choices?.[0]?.message?.content?.trim() || ""
}

export function extractJsonObject(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```json([\s\S]*?)```/i)
  const raw = fenced ? fenced[1] : text
  const start = raw.indexOf("{")
  const end = raw.lastIndexOf("}")
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function completeJson(
  system: string,
  user: string,
  imageDataUrl?: string
): Promise<Record<string, unknown> | null> {
  const { isRemoteEnabled } = getAiConfig()
  if (!isRemoteEnabled) return null

  const userContent: ChatMessage["content"] = imageDataUrl
    ? [
        { type: "text", text: user },
        { type: "image_url", image_url: { url: imageDataUrl } },
      ]
    : user

  const content = await completeRemote([
    { role: "system", content: system },
    { role: "user", content: userContent },
  ])
  return extractJsonObject(content)
}

export async function completeText(system: string, user: string): Promise<string | null> {
  const { isRemoteEnabled } = getAiConfig()
  if (!isRemoteEnabled) return null
  return completeRemote([
    { role: "system", content: system },
    { role: "user", content: user },
  ])
}
