import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { actor, ApiError, apiRoute, dbCheck, readJson } from '@/lib/teaching-server'
import { getScorePages } from '@/lib/score-pages'
import { isPdfPage, pageFileKey, type ScoreStroke } from '@/lib/score-strokes'

type Context = { params: Promise<{ id: string }> }
const position = z.number().int().min(0).max(10000)
const strokeSchema = z.object({ id: z.uuid(), tool: z.enum(['marker', 'highlighter']), points: z.array(z.tuple([position, position])).min(1).max(4096) })

async function ownedPage(request: Request, context: Context) {
  const { user, supabase } = await actor(request)
  const { id } = await context.params
  const score = await supabase.from('scores').select('source,owner_id,pages,image_url,file_id,file_type,file_name').eq('id', id).eq('owner_id', user.id).eq('source', 'student').maybeSingle()
  dbCheck(score.error)
  if (user.role !== 'student' || !score.data) throw new ApiError('个人琴谱不存在', 404)
  const params = new URL(request.url).searchParams
  const pageIndex = z.coerce.number().int().min(0).max(100000).parse(params.get('page'))
  const pages = getScorePages(score.data)
  const isPdf = pages.length === 1 && isPdfPage(pages[0])
  const page = isPdf ? pages[0] : pages[pageIndex]
  const file = page?.file_id || page?.image_url
  if (!file || pageFileKey(page) !== params.get('file')) throw new ApiError('谱页已变动，请重新打开琴谱', 409)
  const key = createHash('sha256').update(JSON.stringify([file, isPdf ? pageIndex : 0])).digest('hex')
  return { supabase, id, key }
}

export async function GET(request: Request, context: Context) {
  return apiRoute(async () => {
    const { supabase, id, key } = await ownedPage(request, context)
    const strokes: ScoreStroke[] = []
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from('score_strokes').select('id,tool,points').eq('score_id', id).eq('page_key', key).order('id').range(offset, offset + 499)
      dbCheck(error)
      strokes.push(...(data ?? []))
      if (!data || data.length < 500) break
    }
    return NextResponse.json(strokes)
  })
}

export async function POST(request: Request, context: Context) {
  return apiRoute(async () => {
    const { supabase, id, key } = await ownedPage(request, context)
    const stroke = strokeSchema.parse(await readJson(request))
    const { error } = await supabase.from('score_strokes').insert({ ...stroke, score_id: id, page_key: key })
    dbCheck(error)
    return NextResponse.json({ id: stroke.id }, { status: 201 })
  })
}

export async function DELETE(request: Request, context: Context) {
  return apiRoute(async () => {
    const { supabase, id, key } = await ownedPage(request, context)
    const { id: strokeId } = z.object({ id: z.uuid() }).parse(await readJson(request))
    const { error } = await supabase.from('score_strokes').delete().eq('score_id', id).eq('page_key', key).eq('id', strokeId)
    dbCheck(error)
    return NextResponse.json({ id: strokeId })
  })
}
