/**
 * Lightweight computer-vision pipeline used before OCR on photographed bills.
 * Everything heavy is a pure function over grayscale arrays so it can be unit tested
 * without a canvas. Steps: grayscale -> shadow flattening -> adaptive threshold ->
 * skew estimation -> rotate -> crop to content.
 */

export interface GrayImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

export function toGrayscale(rgba: Uint8ClampedArray, width: number, height: number): GrayImage {
  const data = new Uint8ClampedArray(width * height)
  for (let i = 0, p = 0; p < data.length; i += 4, p++) {
    data[p] = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]
  }
  return { width, height, data }
}

function integralImage(img: GrayImage) {
  const { width: w, height: h, data } = img
  const stride = w + 1
  const sum = new Float64Array(stride * (h + 1))
  for (let y = 1; y <= h; y++) {
    let row = 0
    for (let x = 1; x <= w; x++) {
      row += data[(y - 1) * w + (x - 1)]
      sum[y * stride + x] = sum[(y - 1) * stride + x] + row
    }
  }
  return { sum, stride }
}

/** Local mean via integral image (box blur of radius r). */
export function localMean(img: GrayImage, radius: number): Float32Array {
  const { width: w, height: h } = img
  const { sum, stride } = integralImage(img)
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius)
    const y1 = Math.min(h - 1, y + radius)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius)
      const x1 = Math.min(w - 1, x + radius)
      const area = (x1 - x0 + 1) * (y1 - y0 + 1)
      const total =
        sum[(y1 + 1) * stride + (x1 + 1)] -
        sum[y0 * stride + (x1 + 1)] -
        sum[(y1 + 1) * stride + x0] +
        sum[y0 * stride + x0]
      out[y * w + x] = total / area
    }
  }
  return out
}

/**
 * Adaptive (local-mean) threshold. Removes shadows and uneven lighting that kill
 * plain global thresholds on phone photos. Output: 0 = ink, 255 = paper.
 */
export function adaptiveThreshold(img: GrayImage, radius?: number, bias = 12): GrayImage {
  const r = radius ?? Math.max(8, Math.round(Math.min(img.width, img.height) / 40))
  const mean = localMean(img, r)
  const out = new Uint8ClampedArray(img.data.length)
  for (let i = 0; i < out.length; i++) {
    out[i] = img.data[i] < mean[i] - bias ? 0 : 255
  }
  return { width: img.width, height: img.height, data: out }
}

/** Fraction of ink pixels; useful to tell whether binarisation made sense. */
export function inkRatio(img: GrayImage) {
  let ink = 0
  for (let i = 0; i < img.data.length; i++) if (img.data[i] < 128) ink++
  return ink / Math.max(1, img.data.length)
}

/**
 * Estimate document skew in degrees (positive = text slopes clockwise on screen).
 * Projection-profile method: the correct angle maximises the variance of row sums.
 */
export function estimateSkew(binary: GrayImage, maxAngle = 7, step = 0.5): number {
  const { width: w, height: h, data } = binary
  const stepPx = Math.max(1, Math.floor(Math.max(w, h) / 700))
  const xs: number[] = []
  const ys: number[] = []
  for (let y = 0; y < h; y += stepPx) {
    for (let x = 0; x < w; x += stepPx) {
      if (data[y * w + x] < 128) {
        xs.push(x)
        ys.push(y)
      }
    }
  }
  if (xs.length < 200) return 0

  const cx = w / 2
  const cy = h / 2
  const bins = h + Math.ceil(w)
  let bestAngle = 0
  let bestScore = -1
  const hist = new Float64Array(bins * 2)

  for (let a = -maxAngle; a <= maxAngle + 1e-9; a += step) {
    hist.fill(0)
    const rad = (a * Math.PI) / 180
    const sin = Math.sin(rad)
    const cos = Math.cos(rad)
    for (let i = 0; i < xs.length; i++) {
      const dx = xs[i] - cx
      const dy = ys[i] - cy
      const yr = Math.round(dx * sin + dy * cos + bins)
      if (yr >= 0 && yr < hist.length) hist[yr]++
    }
    let mean = 0
    for (let i = 0; i < hist.length; i++) mean += hist[i]
    mean /= hist.length
    let variance = 0
    for (let i = 0; i < hist.length; i++) variance += (hist[i] - mean) ** 2
    if (variance > bestScore) {
      bestScore = variance
      bestAngle = a
    }
  }
  // bestAngle is the correction that flattens the lines, i.e. the negative of the skew.
  return Math.abs(bestAngle) < step ? 0 : -bestAngle
}

/** Bounding box of ink with a margin; returns null when page is basically blank. */
export function contentBounds(binary: GrayImage, marginRatio = 0.02) {
  const { width: w, height: h, data } = binary
  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  const rowInk = new Uint32Array(h)
  const colInk = new Uint32Array(w)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[y * w + x] < 128) {
        rowInk[y]++
        colInk[x]++
      }
    }
  }
  // Ignore isolated specks / page borders: need a few ink pixels per line.
  const minRow = Math.max(2, Math.round(w * 0.002))
  const minCol = Math.max(2, Math.round(h * 0.002))
  for (let y = 0; y < h; y++) {
    if (rowInk[y] >= minRow) {
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  for (let x = 0; x < w; x++) {
    if (colInk[x] >= minCol) {
      if (x < minX) minX = x
      if (x > maxX) maxX = x
    }
  }
  if (maxX < 0 || maxY < 0 || maxX - minX < w * 0.2 || maxY - minY < h * 0.1) return null
  const mx = Math.round(w * marginRatio)
  const my = Math.round(h * marginRatio)
  const x = Math.max(0, minX - mx)
  const y = Math.max(0, minY - my)
  return { x, y, width: Math.min(w, maxX + mx) - x, height: Math.min(h, maxY + my) - y }
}

/* ---------------------------- canvas wrappers ---------------------------- */

async function loadBitmap(dataUrl: string) {
  const blob = await (await fetch(dataUrl)).blob()
  return createImageBitmap(blob)
}

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  return canvas
}

function rotateGray(img: GrayImage, degrees: number): GrayImage {
  const src = makeCanvas(img.width, img.height)
  const sctx = src.getContext("2d")
  if (!sctx) return img
  const rgba = sctx.createImageData(img.width, img.height)
  for (let i = 0, p = 0; p < img.data.length; i += 4, p++) {
    rgba.data[i] = rgba.data[i + 1] = rgba.data[i + 2] = img.data[p]
    rgba.data[i + 3] = 255
  }
  sctx.putImageData(rgba, 0, 0)

  const dst = makeCanvas(img.width, img.height)
  const dctx = dst.getContext("2d")
  if (!dctx) return img
  dctx.fillStyle = "#fff"
  dctx.fillRect(0, 0, dst.width, dst.height)
  dctx.translate(dst.width / 2, dst.height / 2)
  dctx.rotate((-degrees * Math.PI) / 180)
  dctx.drawImage(src, -img.width / 2, -img.height / 2)
  const out = dctx.getImageData(0, 0, dst.width, dst.height)
  return toGrayscale(out.data, dst.width, dst.height)
}

export interface EnhanceResult {
  dataUrl: string
  skewDegrees: number
  cropped: boolean
  width: number
  height: number
}

/**
 * Prepares a bill photo for OCR. Never throws: on any failure it returns the original image.
 */
export async function enhanceBillImage(imageDataUrl: string, targetLongSide = 2200): Promise<EnhanceResult> {
  try {
    const bitmap = await loadBitmap(imageDataUrl)
    const longSide = Math.max(bitmap.width, bitmap.height)
    // Down-scale huge phone photos (speeds up OCR) and up-scale tiny ones (small text).
    const scale = longSide > targetLongSide ? targetLongSide / longSide : longSide < 1500 ? Math.min(2.5, 1800 / longSide) : 1
    const canvas = makeCanvas(bitmap.width * scale, bitmap.height * scale)
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) throw new Error("no 2d context")
    ctx.fillStyle = "#fff"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height)
    let gray = toGrayscale(rgba.data, canvas.width, canvas.height)

    // Flatten illumination: divide by a heavily blurred copy of the page.
    const bg = localMean(gray, Math.max(20, Math.round(Math.min(gray.width, gray.height) / 12)))
    const flat = new Uint8ClampedArray(gray.data.length)
    for (let i = 0; i < flat.length; i++) flat[i] = Math.min(255, (gray.data[i] / Math.max(1, bg[i])) * 235)
    gray = { width: gray.width, height: gray.height, data: flat }

    const binary = adaptiveThreshold(gray)
    const ratio = inkRatio(binary)
    // If binarisation went wrong (too much / too little ink) keep the flattened grayscale instead.
    const usable = ratio > 0.005 && ratio < 0.35
    let working = usable ? binary : gray

    const skew = usable ? estimateSkew(binary) : 0
    if (skew !== 0) working = rotateGray(working, skew)

    let cropped = false
    const bounds = usable ? contentBounds(working) : null
    const outGray = working
    let outW = working.width
    let outH = working.height
    let offsetX = 0
    let offsetY = 0
    if (bounds) {
      offsetX = bounds.x
      offsetY = bounds.y
      outW = bounds.width
      outH = bounds.height
      cropped = outW < working.width * 0.97 || outH < working.height * 0.97
    }

    const out = makeCanvas(outW, outH)
    const octx = out.getContext("2d")
    if (!octx) throw new Error("no 2d context")
    const image = octx.createImageData(outW, outH)
    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const v = outGray.data[(y + offsetY) * outGray.width + (x + offsetX)]
        const i = (y * outW + x) * 4
        image.data[i] = image.data[i + 1] = image.data[i + 2] = v
        image.data[i + 3] = 255
      }
    }
    octx.putImageData(image, 0, 0)
    return { dataUrl: out.toDataURL("image/png"), skewDegrees: skew, cropped, width: outW, height: outH }
  } catch {
    return { dataUrl: imageDataUrl, skewDegrees: 0, cropped: false, width: 0, height: 0 }
  }
}
