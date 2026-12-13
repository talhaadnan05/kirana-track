import { describe, expect, it } from "vitest"
import { adaptiveThreshold, contentBounds, estimateSkew, inkRatio, toGrayscale, type GrayImage } from "./imageEnhance"

function textPage(width: number, height: number, angleDeg = 0): GrayImage {
  const data = new Uint8ClampedArray(width * height).fill(255)
  const rad = (angleDeg * Math.PI) / 180
  const cx = width / 2
  const cy = height / 2
  // horizontal "text lines" (thick dashes) rotated by angle
  for (let line = 0; line < 14; line++) {
    const ly = -height * 0.4 + line * (height * 0.8) / 14
    for (let lx = -width * 0.4; lx < width * 0.4; lx += 1) {
      if (Math.floor(lx / 6) % 5 === 4) continue
      for (let t = 0; t < 4; t++) {
        const x = Math.round(cx + lx * Math.cos(rad) - (ly + t) * Math.sin(rad))
        const y = Math.round(cy + lx * Math.sin(rad) + (ly + t) * Math.cos(rad))
        if (x >= 0 && x < width && y >= 0 && y < height) data[y * width + x] = 0
      }
    }
  }
  return { width, height, data }
}

describe("imageEnhance", () => {
  it("converts rgba to grayscale", () => {
    const g = toGrayscale(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1)
    expect(g.data[0]).toBeGreaterThan(250)
    expect(g.data[1]).toBe(0)
  })

  it("adaptive threshold keeps ink under a shadow gradient", () => {
    const w = 120
    const h = 60
    const data = new Uint8ClampedArray(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = 120 + Math.round((x / w) * 120)
    for (let x = 10; x < 110; x++) data[30 * w + x] = Math.max(0, data[30 * w + x] - 70)
    const out = adaptiveThreshold({ width: w, height: h, data }, 10, 15)
    expect(out.data[30 * w + 20]).toBe(0)
    expect(out.data[10 * w + 20]).toBe(255)
    expect(out.data[10 * w + 100]).toBe(255)
  })

  it("estimates skew close to the real angle", () => {
    const skewed = textPage(900, 1200, 3)
    const est = estimateSkew(skewed)
    expect(Math.abs(est - 3)).toBeLessThanOrEqual(1)
    expect(estimateSkew(textPage(900, 1200, 0))).toBe(0)
  })

  it("finds content bounds and ink ratio", () => {
    const page = textPage(900, 1200, 0)
    const b = contentBounds(page)
    expect(b).not.toBeNull()
    expect(b!.width).toBeLessThan(900)
    expect(inkRatio(page)).toBeGreaterThan(0)
    expect(contentBounds({ width: 100, height: 100, data: new Uint8ClampedArray(10000).fill(255) })).toBeNull()
  })
})
