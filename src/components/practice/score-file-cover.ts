// An optional first-page cover should never keep an uploaded score waiting for the PDF reader.
export async function getAutomaticScoreCover(file: File): Promise<File | null> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const fallback = new Promise<null>(resolve => {
    timer = setTimeout(() => { resolve(null); controller.abort() }, 20_000)
  })
  try { return await Promise.race([getUploadedScoreCover(file, controller.signal), fallback]) }
  finally { clearTimeout(timer) }
}

export async function getUploadedScoreCover(file: File, signal = new AbortController().signal): Promise<File | null> {
  signal.throwIfAborted()
  try {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      const { extractPdfCover } = await import('./score-pdf')
      return await extractPdfCover(file, signal)
    }
    if (!file.type.startsWith('image/')) return null
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      signal.throwIfAborted()
      const scale = Math.min(1, 1100 / Math.max(image.naturalWidth, image.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      const context = canvas.getContext('2d')
      if (!context) return null
      context.fillStyle = 'white'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.87))
      signal.throwIfAborted()
      return blob ? new File([blob], file.name.replace(/\.[^.]+$/, '') + '-封面.jpg', { type: blob.type }) : null
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch {
    signal.throwIfAborted()
    return null
  }
}
