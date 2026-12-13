/**
 * Camera barcode decoding that works in every browser:
 *  - Chrome/Edge/Android: native BarcodeDetector (fast, hardware accelerated)
 *  - Safari/iOS, Firefox, desktop without shape detection: ZXing (WASM-free JS) fallback
 * ZXing is dynamically imported so it never slows the first page load.
 */

export interface DecodedCode {
  value: string
  format: string
}

export interface FrameDecoder {
  kind: "native" | "zxing"
  decode: (video: HTMLVideoElement) => Promise<DecodedCode | null>
}

const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"]

type NativeDetector = { detect: (src: CanvasImageSource) => Promise<{ rawValue?: string; format?: string }[]> }
type NativeDetectorCtor = {
  new (opts?: { formats?: string[] }): NativeDetector
  getSupportedFormats?: () => Promise<string[]>
}

async function createNativeDecoder(): Promise<FrameDecoder | null> {
  const Ctor = (globalThis as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector
  if (!Ctor) return null
  try {
    const supported = (await Ctor.getSupportedFormats?.()) ?? NATIVE_FORMATS
    const formats = NATIVE_FORMATS.filter((f) => supported.includes(f))
    // Some desktop builds expose the class but support nothing useful.
    if (!formats.some((f) => f.startsWith("ean") || f.startsWith("upc"))) return null
    const detector = new Ctor({ formats })
    return {
      kind: "native",
      decode: async (video) => {
        const hit = (await detector.detect(video))[0]
        const value = hit?.rawValue?.trim()
        return value ? { value, format: hit?.format || "unknown" } : null
      },
    }
  } catch {
    return null
  }
}

async function createZxingDecoder(): Promise<FrameDecoder> {
  const zxing = await import("@zxing/library")
  const hints = new Map<import("@zxing/library").DecodeHintType, unknown>()
  hints.set(zxing.DecodeHintType.POSSIBLE_FORMATS, [
    zxing.BarcodeFormat.EAN_13,
    zxing.BarcodeFormat.EAN_8,
    zxing.BarcodeFormat.UPC_A,
    zxing.BarcodeFormat.UPC_E,
    zxing.BarcodeFormat.CODE_128,
    zxing.BarcodeFormat.CODE_39,
    zxing.BarcodeFormat.ITF,
    zxing.BarcodeFormat.QR_CODE,
  ])
  hints.set(zxing.DecodeHintType.TRY_HARDER, true)
  const reader = new zxing.MultiFormatReader()
  reader.setHints(hints)

  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d", { willReadFrequently: true })

  return {
    kind: "zxing",
    decode: async (video) => {
      if (!ctx || !video.videoWidth) return null
      // Decode the centre band: faster, and the aiming box in the UI matches it.
      const sw = video.videoWidth * 0.8
      const sh = video.videoHeight * 0.5
      const sx = (video.videoWidth - sw) / 2
      const sy = (video.videoHeight - sh) / 2
      const scale = Math.min(1, 960 / sw)
      canvas.width = Math.round(sw * scale)
      canvas.height = Math.round(sh * scale)
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
      try {
        const luminance = new zxing.HTMLCanvasElementLuminanceSource(canvas)
        const bitmap = new zxing.BinaryBitmap(new zxing.HybridBinarizer(luminance))
        const result = reader.decodeWithState(bitmap)
        const value = result.getText()?.trim()
        return value ? { value, format: zxing.BarcodeFormat[result.getBarcodeFormat()] } : null
      } catch {
        // NotFoundException on frames without a code is normal.
        return null
      }
    },
  }
}

export async function createFrameDecoder(): Promise<FrameDecoder> {
  return (await createNativeDecoder()) ?? (await createZxingDecoder())
}
