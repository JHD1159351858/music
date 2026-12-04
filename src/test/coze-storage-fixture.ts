import { once } from 'node:events'
import { mkdtemp, rmdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'

export async function mockCozeBucket(t: TestContext) {
  const bucket = 'test-bucket'
  const token = 'test-storage-token'
  const files = new Map<string, Buffer>()
  const signatures: string[] = []
  let active = 0
  let peak = 0
  const server = createServer(async (request, response) => {
    if (request.headers['x-storage-token'] !== token) {
      response.writeHead(401).end()
      return
    }
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(Buffer.from(chunk))
    const body = Buffer.concat(chunks)
    if (request.method === 'POST' && pathname === '/sign-url') {
      const { path: key, bucket_name, expire_time } = JSON.parse(body.toString())
      if (bucket_name !== bucket || expire_time !== 604800) { response.writeHead(400).end(); return }
      signatures.push(key)
      active++
      peak = Math.max(peak, active)
      await new Promise(resolve => setTimeout(resolve, 10))
      active--
      if (!files.has(key)) { response.writeHead(404).end(); return }
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ data: { url: `https://signed.invalid/${key}` } }))
      return
    }
    const prefix = `/${bucket}/`
    if (pathname.startsWith(prefix)) {
      const key = decodeURIComponent(pathname.slice(prefix.length))
      if (request.method === 'PUT') {
        files.set(key, body)
        response.writeHead(200, { ETag: '"test-etag"' }).end()
        return
      }
      if (request.method === 'DELETE') {
        files.delete(key)
        response.writeHead(204).end()
        return
      }
    }
    response.writeHead(404).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const project = await mkdtemp(join(tmpdir(), 'coze-bucket-fixture-'))
  const keys = ['PROJECT_PATH', 'COZE_INTEGRATION_BASE_URL', 'COZE_API_TOKEN', 'COZE_BUCKET_ENDPOINT_URL', 'COZE_BUCKET_NAME', 'COZE_WORKLOAD_IDENTITY_API_KEY'] as const
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  // The SDK reads .coze and .env under PROJECT_PATH before considering the bucket variables.
  process.env.PROJECT_PATH = project
  // The SDK may flush diagnostics after the test server has closed. Keep that fetch in memory.
  process.env.COZE_INTEGRATION_BASE_URL = 'data:text/plain,coze-test'
  process.env.COZE_API_TOKEN = 'test-sdk-token'
  process.env.COZE_BUCKET_ENDPOINT_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.COZE_BUCKET_NAME = bucket
  process.env.COZE_WORKLOAD_IDENTITY_API_KEY = token
  t.after(async () => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
    await new Promise<void>(resolve => server.close(() => resolve()))
    await rmdir(project)
  })
  return { files, signatures, get peak() { return peak } }
}
