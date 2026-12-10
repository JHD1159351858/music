import { NextResponse } from 'next/server'
import { z } from 'zod'
import { actor, ApiError, apiRoute, dbCheck, readJson } from '@/lib/teaching-server'

const folderName = z.string().trim().min(1, '请输入文件夹名称').max(80)

export async function GET(request: Request) {
  return apiRoute(async () => {
    const { user, supabase } = await actor(request)
    const { data, error } = await supabase.from('score_folders').select('name').eq('owner_id', user.id).order('name')
    dbCheck(error)
    return NextResponse.json((data ?? []).map(row => row.name))
  })
}

export async function POST(request: Request) {
  return apiRoute(async () => {
    const { user, supabase } = await actor(request)
    const { name } = z.object({ name: folderName }).parse(await readJson(request))
    const { error } = await supabase.from('score_folders').upsert({ owner_id: user.id, name }, { onConflict: 'owner_id,name', ignoreDuplicates: true })
    dbCheck(error)
    return NextResponse.json({ name })
  })
}

export async function PATCH(request: Request) {
  return apiRoute(async () => {
    const { user, supabase } = await actor(request)
    const { name, score_id } = z.object({ name: folderName.nullable(), score_id: z.string().min(1).max(36) }).parse(await readJson(request))
    if (name !== null) {
      const folder = await supabase.from('score_folders').select('id').eq('owner_id', user.id).eq('name', name).maybeSingle()
      dbCheck(folder.error)
      if (!folder.data) throw new ApiError('未找到自己的文件夹', 404)
    }
    const { data, error } = await supabase.from('scores').update({ folder_name: name }).eq('id', score_id).eq('source', user.role).eq('owner_id', user.id).select('id').maybeSingle()
    dbCheck(error)
    if (!data) throw new ApiError('只能整理自己的琴谱', 404)
    return NextResponse.json({ name })
  })
}
