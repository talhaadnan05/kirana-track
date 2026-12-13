import { enhanceBillImage } from "./imageEnhance"

let workerPromise: Promise<import("tesseract.js").Worker> | null = null

export async function tryBrowserTextDetector(imageDataUrl: string): Promise<string> {
  const Detector = (
    globalThis as {
      TextDetector?: new () => { detect: (source: ImageBitmap) => Promise<{ rawValue?: string }[]> }
    }
  ).TextDetector
  if (!Detector) return ""
  try {
    const blob = await (await fetch(imageDataUrl)).blob()
    const bitmap = await createImageBitmap(blob)
    const texts = await new Detector().detect(bitmap)
    return texts
      .map((row) => row.rawValue || "")
      .filter(Boolean)
      .join("\n")
  } catch {
    return ""
  }
}

function looksLikeInvoiceText(text: string) {
  const lines = text.split(/\n/).map((line) => line.trim()).filter(Boolean)
  if (text.replace(/\s/g, "").length < 80 || lines.length < 4) return false
  return /\d/.test(text) && /(qty|rate|total|gst|invoice|bill|\d\s*[x×*]\s*\d)/i.test(text)
}

async function getTesseractWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, PSM } = await import("tesseract.js")
      const worker = await createWorker("eng", 1, {
        logger: () => undefined,
      })
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      })
      return worker
    })()
    workerPromise.catch(() => {
      workerPromise = null
    })
  }
  return workerPromise
}

/** Start loading the OCR engine in the background so the first scan does not wait for it. */
export function warmUpOcr() {
  void getTesseractWorker().catch(() => {
    workerPromise = null
  })
}

export type OcrPass = "clean-block" | "clean-auto" | "raw-auto"

export interface OcrCandidate {
  pass: OcrPass
  text: string
  confidence: number
}

/**
 * Yields OCR candidates one pass at a time so the caller can stop as soon as a pass
 * produces a parseable bill (saves seconds on phones). Pass order:
 *  1. CV-cleaned image, single-block layout (best for ruled tables)
 *  2. CV-cleaned image, automatic layout
 *  3. original photo, automatic layout
 */
export async function* ocrPasses(imageDataUrl: string): AsyncGenerator<OcrCandidate> {
  const { PSM } = await import("tesseract.js")
  // Engine load and image clean-up run side by side (engine is usually already warm).
  const [worker, enhancedResult] = await Promise.all([
    getTesseractWorker(),
    enhanceBillImage(imageDataUrl, 1600),
  ])
  const enhanced = enhancedResult.dataUrl

  const plan: { pass: OcrPass; image: string; psm: (typeof PSM)[keyof typeof PSM] }[] = [
    { pass: "clean-block", image: enhanced, psm: PSM.SINGLE_BLOCK },
    { pass: "clean-auto", image: enhanced, psm: PSM.AUTO },
    { pass: "raw-auto", image: imageDataUrl, psm: PSM.AUTO },
  ]

  for (const step of plan) {
    try {
      await worker.setParameters({ tessedit_pageseg_mode: step.psm })
      const result = await worker.recognize(step.image)
      yield { pass: step.pass, text: result.data.text || "", confidence: result.data.confidence || 0 }
    } catch {
      workerPromise = null
      return
    }
  }
}

/** Convenience wrapper that returns the first non-empty text (kept for older callers). */
export async function readImageText(imageDataUrl: string): Promise<string> {
  const fromBrowser = await tryBrowserTextDetector(imageDataUrl)
  if (looksLikeInvoiceText(fromBrowser)) return fromBrowser
  try {
    for await (const candidate of ocrPasses(imageDataUrl)) {
      if (candidate.text.trim()) return candidate.text
    }
  } catch {
    workerPromise = null
  }
  return fromBrowser || ""
}
