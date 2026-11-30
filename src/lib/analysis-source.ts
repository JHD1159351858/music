export const MAX_ANALYSIS_SOURCE_BYTES = 8 * 1024 * 1024
export type ScoreSource = { format: 'musicxml' | 'mxl' | 'abc' | 'image'; name: string; encoding: 'text' | 'base64' | 'data-url' }
export type StoredScoreSource = ScoreSource & { content: string }

export function publicScoreLink(value: string) {
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('请输入公开的 HTTPS 乐谱文件链接') }
  const host = url.hostname.toLowerCase()
  const privateIpv4 = /^(?:0|10|127|169\.254|172\.(?:1[6-9]|2\d|3[01])|192\.168|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))(?:\.|$)/.test(host)
  if (url.protocol !== 'https:' || url.username || url.password || url.port || privateIpv4 ||
    host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') ||
    host.includes(':') || !host.includes('.')) throw new Error('请使用公开的 HTTPS 乐谱文件链接')
  return url
}

export async function fetchScoreLink(value: string, signal: AbortSignal): Promise<File> {
  const url = publicScoreLink(value)
  const response = await fetch(url.href, {
    mode: 'cors', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal,
  }).catch(() => { throw new Error('此链接暂不能直接读取，请下载后上传；提供方需要允许跨域访问') })
  if (!response.ok || !response.body) throw new Error('无法读取此乐谱链接，请下载后上传')
  if (Number(response.headers.get('content-length')) > MAX_ANALYSIS_SOURCE_BYTES) throw new Error('链接文件不能超过 8 MiB')
  const reader = response.body.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value: chunk } = await reader.read()
      if (done) break
      size += chunk.byteLength
      if (size > MAX_ANALYSIS_SOURCE_BYTES) {
        await reader.cancel()
        throw new Error('链接文件不能超过 8 MiB')
      }
      chunks.push(new Uint8Array(chunk))
    }
  } finally { reader.releaseLock() }
  if (!size) throw new Error('链接文件为空')
  const type = (response.headers.get('content-type') ?? '').split(';')[0].toLowerCase()
  const extension = ({ 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'application/vnd.recordare.musicxml+xml': '.musicxml', 'application/vnd.recordare.musicxml': '.mxl' } as Record<string, string>)[type]
  const name = decodeURIComponent(url.pathname.split('/').pop() || '乐谱文件').replace(/[\\/\u0000-\u001f]/g, '_')
  return new File(chunks, /\.(?:musicxml|mxl|xml|abc|png|jpe?g|webp)$/i.test(name) ? name : name + (extension ?? '.xml'), { type })
}
