import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

export const runtime = 'nodejs'

export async function GET(_request: Request, { params }: { params: Promise<{ version: string; asset: string[] }> }) {
  const { version, asset } = await params
  const name = asset.join('/')
  if (version !== '1.2.3' || !/^(?:audio_bundle\.js|wasm\/audio_wasm_(?:module_)?internal\.(?:js|wasm))$/.test(name)) return new Response(null, { status: 404 })
  try {
    const file = await readFile(resolve(process.cwd(), 'node_modules/@mediapipe/tasks-audio', ...asset))
    return new Response(new Uint8Array(file), { headers: {
      'Content-Type': name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    } })
  } catch { return new Response(null, { status: 404 }) }
}
