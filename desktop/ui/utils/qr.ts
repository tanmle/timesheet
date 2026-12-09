import jsQR from 'jsqr'
import { ipc } from '../ipc'

export async function decodeQrFromBlob(blob: Blob): Promise<string> {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    await new Promise<void>((res, rej) => {
      img.onload = () => res()
      img.onerror = () => rej(new Error('Failed to load image'))
      img.src = url
    })
    const pad = 20
    const canvas = document.createElement('canvas')
    canvas.width = img.width + pad * 2
    canvas.height = img.height + pad * 2
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, pad, pad)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const code = jsQR(data.data, data.width, data.height, {
      inversionAttempts: 'attemptBoth',
    })
    if (!code) throw new Error('No QR code found in image')
    return code.data
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function tryDecodeQrFromPasteEvent(e: ClipboardEvent): Promise<string | null> {
  let file: File | null = null
  const items = e.clipboardData?.items
  if (items) {
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        file = item.getAsFile()
        if (file) break
      }
    }
  }
  if (!file) {
    file =
      Array.from(e.clipboardData?.files || []).find((f) => f.type.startsWith('image/')) || null
  }

  if (file) {
    e.preventDefault()
    try {
      return await decodeQrFromBlob(file)
    } catch {
      return await ipc.qrDecodeClipboard()
    }
  }

  // WebView2 often omits image data from ClipboardEvent when a text input is focused
  const text = e.clipboardData?.getData('text/plain') || ''
  if (!text) {
    try {
      const decoded = await ipc.qrDecodeClipboard()
      e.preventDefault()
      return decoded
    } catch {
      return null
    }
  }

  return null
}
