import { unzipSync } from 'fflate'

const decoder = new TextDecoder('utf-8')

// .mxl 是 MusicXML 的 zip 封装：优先按 META-INF/container.xml 的 rootfile 取主谱，
// 缺失时退化为包内第一个非 META-INF 的 .xml/.musicxml。纯 JS 解压，不依赖 Python 环境。
export function readCompressedScore(buffer: Buffer): string {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(new Uint8Array(buffer))
  } catch {
    throw new Error('无法解压 .mxl 谱面，请确认文件完整，或导出为 .musicxml 后重新上传')
  }
  const names = Object.keys(files)
  if (!names.length) throw new Error('压缩谱面内没有内容')
  const container = files['META-INF/container.xml']
  if (container) {
    const rootPath = /full-path\s*=\s*"([^"]+)"/i.exec(decoder.decode(container))?.[1]?.replace(/^\/+/, '')
    if (rootPath && files[rootPath]) return decoder.decode(files[rootPath])
  }
  const main = names.find(name => !name.startsWith('META-INF/') && /\.(?:musicxml|xml)$/i.test(name))
  if (!main) throw new Error('压缩谱面中未找到 MusicXML 内容')
  return decoder.decode(files[main])
}
