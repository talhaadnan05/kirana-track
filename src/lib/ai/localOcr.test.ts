import { describe, expect, it } from "vitest"
import { tryBrowserTextDetector } from "./localOcr"

describe("local OCR", () => {
  it("returns empty when the browser has no TextDetector", async () => {
    const text = await tryBrowserTextDetector("data:image/png;base64,xx")
    expect(text).toBe("")
  })
})
