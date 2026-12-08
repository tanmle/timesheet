import jsQR from 'jsqr'

/**
 * Decode a QR code from an image File or Blob (uploaded, dropped, or pasted from clipboard).
 * Returns the decoded string (e.g. `otpauth://totp/...`), or throws if no QR code is found.
 */
export async function decodeQrFromBlob(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob)
  try {
    const maxDim = 1600
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')

    // White background helps when decoding transparent PNG QR codes
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(bitmap, 0, 0, width, height)

    const imageData = ctx.getImageData(0, 0, width, height)
    const result = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' })
    if (!result?.data) {
      throw new Error('No QR code found in image')
    }
    return result.data
  } finally {
    bitmap.close()
  }
}
