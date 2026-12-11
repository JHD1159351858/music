import { execFile, execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { ApiError } from './teaching-server'
import type { AnalysisResult, Music21Details } from './score-analysis'

const MAX_FILE_BYTES = 8 * 1024 * 1024
// Python bounds Unicode code points; JavaScript counts two UTF-16 units for some characters.
const string = z.string().max(3200)
const number = z.number().finite()
const nullableString = string.nullable()
const background = z.string().max(200000).nullable()
const position = { measure: number.nullable(), beat: number.nullable(), offset: number }
export const music21ResultSchema = z.object({
  title: nullableString, composer: nullableString, key: nullableString, range: nullableString,
  noteCount: z.number().int().min(0).max(10000).nullable(), chordColor: nullableString,
  pitchHistogram: z.record(z.string().max(16), z.number().int().nonnegative()).nullable(),
  pitchSequence: z.array(z.object({ index: number, midi: number, note: string })).max(10000).nullable(),
  summary: nullableString, background, workBackground: background, composerBackground: background,
  creationYear: nullableString, period: nullableString, melody: nullableString,
  provenance: z.literal('musicxml'), warnings: z.array(string).max(30),
  music21: z.object({
    version: z.string().max(80), partCount: z.number().int().nonnegative(), measureCount: z.number().int().nonnegative(), restCount: z.number().int().nonnegative(),
    timeSignatures: z.array(string).max(1000), tempos: z.array(number).max(1000), declaredKeys: z.array(string).max(1000),
    estimatedKey: z.object({ name: string, correlation: number.nullable() }).nullable(),
    notes: z.array(z.object({ ...position, index: number, midi: number, note: string, part: z.string().max(160), duration: number.nonnegative(), voice: z.string().max(80).nullable() })).max(10000),
    chords: z.array(z.object({ ...position, notes: z.array(string).max(128), name: string, romanNumeral: nullableString })).max(5000),
  }),
})

export type Music21Analysis = AnalysisResult & { music21: Music21Details }
let activeParsers = 0

export interface Music21Interpreter { python: string; pythonPath?: string }

const interpreterCache = new Map<string, Music21Interpreter>()

// 必须导入 converter：残缺安装（空 __init__.py）会让 `import music21` 变成 namespace package 而“成功”，
// 只有真正导入子模块才能证明依赖完整，否则探活通过、analyze.py 一用就失败。
const PROBE = 'import music21, defusedxml; from music21 import converter'

function usable(interpreter: Music21Interpreter): boolean {
  try {
    execFileSync(interpreter.python, ['-c', PROBE], {
      encoding: 'utf8', timeout: 15_000, stdio: 'ignore',
      env: interpreter.pythonPath ? { ...process.env, PYTHONPATH: interpreter.pythonPath } : process.env,
    })
    return true
  } catch { return false }
}

export function resolveMusic21Python(projectRoot: string = process.cwd()): Music21Interpreter {
  const explicit = process.env.ZHIYIN_MUSIC21_PYTHON?.trim()
  if (explicit) return { python: explicit }
  const cached = interpreterCache.get(projectRoot)
  if (cached) return cached
  const packages = path.join(projectRoot, '.python-packages')
  // 只有现成的依赖目录才值得加 PYTHONPATH 候选；残缺目录会探活失败后自然跳过。
  const hasPackages = existsSync(path.join(packages, 'music21'))
  const candidates: Music21Interpreter[] = []
  const add = (python: string) => {
    candidates.push({ python })
    if (hasPackages) candidates.push({ python, pythonPath: packages })
  }
  const venv = path.join(projectRoot, '.venv-music21', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
  if (existsSync(venv)) add(venv)
  const standalone = path.join(projectRoot, '.python-runtime', 'python', 'bin', 'python3')
  if (process.platform !== 'win32' && existsSync(standalone)) {
    // 自包含解释器自身不含依赖，优先带上 .python-packages 再试裸解释器。
    if (hasPackages) candidates.push({ python: standalone, pythonPath: packages })
    candidates.push({ python: standalone })
  }
  add(process.platform === 'win32' ? 'python' : 'python3')
  for (const candidate of candidates) {
    if (usable(candidate)) { interpreterCache.set(projectRoot, candidate); return candidate }
  }
  return candidates[candidates.length - 1]
}

// 内置解析器：vendor/music21-analyze 由 build.sh 打包成自包含可执行文件（含 Python 与 music21），
// 运行时直接 spawn，不依赖系统 python3/pip——生产容器没有 Python，这是线上深度解析的唯一可用路径。
export interface Music21Parser { executable: string; args: string[]; pythonPath?: string }

const parserCache = new Map<string, Music21Parser>()
const PROBE_INPUT = JSON.stringify({
  name: 'probe.musicxml',
  contentBase64: Buffer.from('<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Probe</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>').toString('base64'),
})

// 探活失败原因要留证据：生产容器缺 glibc、/tmp 不可写、路径不对都表现为“降级”，
// 只有拿到 stderr 才能区分，避免反复盲改。
function probeBuiltin(executable: string): string {
  try {
    const stdout = execFileSync(executable, [], { input: PROBE_INPUT, encoding: 'utf8', timeout: 30_000, stdio: ['pipe', 'pipe', 'pipe'] })
    return stdout.includes('provenance') ? 'ok' : `unexpected: ${stdout.slice(0, 300)}`
  } catch (error) {
    const failure = error as { code?: string | number; signal?: string; stderr?: Buffer | string; message?: string }
    const stderr = typeof failure.stderr === 'string' ? failure.stderr : failure.stderr?.toString() ?? ''
    return [failure.code !== undefined ? `code=${failure.code}` : '', failure.signal ? `signal=${failure.signal}` : '', (stderr || failure.message || '').slice(0, 600)].filter(Boolean).join(' | ').slice(0, 900)
  }
}

function builtinUsable(executable: string): boolean { return probeBuiltin(executable) === 'ok' }

export interface Music21Diagnostics {
  cwd: string; platform: string; arch: string; node: string; osRelease: string | null
  binaries: Array<{ path: string; exists: boolean; probe: string }>
  python: Array<{ python: string; pythonPath: string | null; usable: boolean }>
  chosen: { executable: string; args: string[]; pythonPath: string | null }
}

export function diagnoseMusic21(projectRoot: string = process.cwd()): Music21Diagnostics {
  const binaries = [path.join(projectRoot, 'dist', 'python', 'analyze'), path.join(projectRoot, 'vendor', 'music21-analyze')]
    .map(binary => ({ path: binary, exists: existsSync(binary), probe: existsSync(binary) ? probeBuiltin(binary) : 'missing' }))
  const venv = path.join(projectRoot, '.venv-music21', 'bin', 'python')
  const standalone = path.join(projectRoot, '.python-runtime', 'python', 'bin', 'python3')
  const python = [venv, standalone, 'python3'].map(candidate => ({ python: candidate, pythonPath: null as string | null, usable: existsSync(candidate) || candidate === 'python3' ? usable({ python: candidate }) : false }))
  const parser = resolveMusic21Parser(projectRoot)
  let osRelease: string | null = null
  try { osRelease = readFileSync('/etc/os-release', 'utf8').slice(0, 400) } catch { osRelease = null }
  return {
    cwd: projectRoot, platform: process.platform, arch: process.arch, node: process.version, osRelease,
    binaries, python, chosen: { executable: parser.executable, args: parser.args, pythonPath: parser.pythonPath ?? null },
  }
}

export function resolveMusic21Parser(projectRoot: string = process.cwd()): Music21Parser {
  const script = path.join(projectRoot, 'scripts', 'music21', 'analyze.py')
  const explicit = process.env.ZHIYIN_MUSIC21_PYTHON?.trim()
  if (explicit) return { executable: explicit, args: [script] }
  const cached = parserCache.get(projectRoot)
  if (cached) return cached
  const remember = (parser: Music21Parser) => { parserCache.set(projectRoot, parser); return parser }
  for (const builtin of [path.join(projectRoot, 'dist', 'python', 'analyze'), path.join(projectRoot, 'vendor', 'music21-analyze')]) {
    if (existsSync(builtin) && builtinUsable(builtin)) return remember({ executable: builtin, args: [] })
  }
  const python = resolveMusic21Python(projectRoot)
  return remember({ executable: python.python, args: [script], pythonPath: python.pythonPath })
}

export function invalidateMusic21Interpreter(projectRoot: string = process.cwd()): void {
  interpreterCache.delete(projectRoot)
  parserCache.delete(projectRoot)
}

function validFile(name: string, size: number): void {
  if (!/\.(?:musicxml|mxl|xml)$/i.test(name)) throw new ApiError('请上传 MusicXML 文件（.musicxml、.mxl 或 .xml）', 415)
  if (!size) throw new ApiError('请选择非空的 MusicXML 文件')
  if (size > MAX_FILE_BYTES) throw new ApiError('MusicXML 文件不能超过 8MB', 413)
}

export async function readMusicXmlUpload(request: Request): Promise<{ name: string; content: Buffer }> {
  const limit = MAX_FILE_BYTES + 64 * 1024
  const length = Number(request.headers.get('content-length'))
  if (Number.isFinite(length) && length > limit) throw new ApiError('MusicXML 文件不能超过 8MB', 413)
  const reader = request.body?.getReader()
  if (!reader) throw new ApiError('请选择非空的 MusicXML 文件')
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      total += chunk.value.byteLength
      if (total > limit) {
        await reader.cancel()
        throw new ApiError('MusicXML 文件不能超过 8MB', 413)
      }
      chunks.push(chunk.value)
    }
  } finally { reader.releaseLock() }
  let form: FormData
  try {
    form = await new Request(request.url, { method: 'POST', headers: { 'content-type': request.headers.get('content-type') ?? '' }, body: Buffer.concat(chunks) }).formData()
  } catch { throw new ApiError('上传内容无效，请重新选择 MusicXML 文件') }
  const files = form.getAll('file')
  if (files.length !== 1) throw new ApiError('每次请选择一个 MusicXML 文件')
  const file = files[0]
  if (!(file instanceof File)) throw new ApiError('请选择非空的 MusicXML 文件')
  validFile(file.name, file.size)
  return { name: file.name, content: Buffer.from(await file.arrayBuffer()) }
}

export async function analyzeMusicXml(content: Buffer, name: string): Promise<Music21Analysis> {
  validFile(name, content.byteLength)
  if (activeParsers >= 2) throw new ApiError('乐谱分析正忙，请稍后重试', 429)
  const parser = resolveMusic21Parser()
  const parserEnvironment: NodeJS.ProcessEnv = { NODE_ENV: process.env.NODE_ENV, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1', MPLBACKEND: 'Agg', ...(parser.pythonPath ? { PYTHONPATH: parser.pythonPath } : {}) }
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'SYSTEMDRIVE']) {
    if (process.env[key] !== undefined) parserEnvironment[key] = process.env[key]
  }
  activeParsers++
  try {
    return await new Promise<Music21Analysis>((resolve, reject) => {
      const child = execFile(parser.executable, parser.args, {
        encoding: 'utf8', timeout: 60_000, maxBuffer: 12 * 1024 * 1024, windowsHide: true,
        env: parserEnvironment,
      }, (error, stdout) => {
        if (error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
          reject(new ApiError('乐谱分析结果过大，请分段导出后再试', 413))
          return
        }
        let raw: unknown
        try { raw = JSON.parse(stdout.trim()) }
        catch {
          invalidateMusic21Interpreter()
          reject(new ApiError(error?.killed ? '乐谱分析超时，请缩短谱面后重试' : '乐谱深度解析暂不可用，请稍后重试或改用 MusicXML 文本上传', error?.killed ? 504 : 503))
          return
        }
        const failure = z.object({ error: string, code: z.enum(['invalid', 'too-large', 'unavailable']) }).safeParse(raw)
        if (failure.success) {
          if (failure.data.code === 'unavailable') invalidateMusic21Interpreter()
          reject(new ApiError(failure.data.error, failure.data.code === 'unavailable' ? 503 : failure.data.code === 'too-large' ? 413 : 422))
          return
        }
        const parsed = music21ResultSchema.safeParse(raw)
        if (error || !parsed.success) {
          reject(new ApiError('music21 返回的分析数据无效，请检查谱面或解析环境', 502))
          return
        }
        resolve(parsed.data)
      })
      child.stdin?.on('error', () => { /* Process exit is handled by execFile's callback. */ })
      child.stdin?.end(JSON.stringify({ name, contentBase64: content.toString('base64') }))
    })
  } finally { activeParsers-- }
}
