#!/usr/bin/env node
/**
 * 售前演示种子数据：向生产库写入固定前缀 id 的逼真案例数据。
 *
 * 用法（由 --env-file 注入 CODER_SUPABASE_URL / CODER_SUPABASE_SERVICE_ROLE_KEY）：
 *   node --env-file=zhiyin-secrets.env scripts/seed-demo.mjs            # 写入演示数据
 *   node --env-file=zhiyin-secrets.env scripts/seed-demo.mjs --cleanup  # 删除全部演示数据
 *
 * 安全约束：
 *   - 演示学生 profile id: de000000-0000-0000-0000-0000000000XX (01..15)
 *     演示任务 id:         ta000000-0000-0000-0000-0000000000XX
 *     演示帖子 id:         po000000-0000-0000-0000-0000000000XX
 *     其余实体（练习/提交/评论/点赞/成员）用 randomUUID，通过关联键清理。
 *   - 教师数据全部挂 fc74007b-b54e-50f2-a939-1aa722fab50f（脚本含该行角色 UPDATE）。
 *   - 只插入固定前缀 id / 新建随机 id 的行；--cleanup 只删演示学生/任务/帖子及关联行。
 *   - 班级仅引用已存在的 钢琴一班/钢琴二班；曲目关联生产库真实 published 的 scores。
 */
import { createClient } from '@supabase/supabase-js'

const TEACHER_ID = 'fc74007b-b54e-50f2-a939-1aa722fab50f'
const CLASS_A = 'c3b2d708-f204-41eb-8c3d-45e75a174f01' // 钢琴一班
const CLASS_B = '27135714-1463-488a-82af-4220a3a94e8c' // 钢琴二班
const STU_P = 'de000000-0000-0000-0000-0000000000'
const TASK_P = 'ta000000-0000-0000-0000-0000000000'
const POST_P = 'po000000-0000-0000-0000-0000000000'

if (!process.env.CODER_SUPABASE_URL || !process.env.CODER_SUPABASE_SERVICE_ROLE_KEY) {
  console.error('缺少 CODER_SUPABASE_URL / CODER_SUPABASE_SERVICE_ROLE_KEY（请用 --env-file=zhiyin-secrets.env）')
  process.exit(1)
}
const sb = createClient(process.env.CODER_SUPABASE_URL, process.env.CODER_SUPABASE_SERVICE_ROLE_KEY)

const DAY = 24 * 60 * 60 * 1000
const now = Date.now()
const uuid = () => crypto.randomUUID()
const stuId = (i) => STU_P + String(i).padStart(2, '0')

// 固定种子伪随机（可复现）
let _s = 20261023
const rand = (a, b) => { _s = (_s * 1664525 + 1013904223) & 0xffffffff; return a + ((_s >>> 0) / 4294967296) * (b - a) }
const pick = (arr) => arr[Math.floor(rand(0, arr.length))]
const isoDay = (d) => new Date(d).toISOString().slice(0, 10)

const NAME = ['陈思雨','刘子墨','王欣然','李佳凝','张梓萱','赵一诺','周雨桐','吴语嫣','郑浩然','孙梦琪','林晨曦','何语欣','高梓涵','唐芷若','罗诗涵']

const PIECE_POOL = [
  { t: '晴天', d: 0.4 },
  { t: '小前奏曲与赋格', d: 0.2 },
  { t: '贝多芬', d: 0.14 },
  { t: '彩云追月', d: 0.12 },
  { t: '圆舞曲', d: 0.08 },
  { t: '晴天', d: 0.06 },
]
function weightedPiece() { let r = rand(0, 1); for (const p of PIECE_POOL) { if (r < p.d) return p.t; r -= p.d } return '晴天' }

const TASKS = [
  { title: '《晴天》全曲连贯弹奏', scoreTitle: '晴天', desc: '本周重点：把《晴天》全曲无停顿弹下来。双手衔接自然，八分音符均匀，连贯不破句，录音上传。' },
  { title: '复调慢练 · 小前奏曲与赋格', scoreTitle: '小前奏曲与赋格 维也纳原始版', desc: '小前奏曲与赋格 维也纳原始版 分手慢练，注意指法与声部线条，先慢后快并附练习心得。' },
  { title: '贝多芬协奏曲片段', scoreTitle: '贝多芬G大调第四钢琴协奏曲', desc: '贝多芬G大调第四钢琴协奏曲第一乐章主题片段，装饰音弹清楚、踏板换干净，附录音。' },
]

const FEEDBACK = [
  '整体节奏稳定，力度层次再明显一点更好，结尾的渐强要提前做。',
  '手指渐松，手腕还是稍紧，多用慢速把右手线条唱出来。',
  '装饰音要当正拍音符，你有点抢，建议分拍慢练两遍。',
  '踏板换得干净些就更好了，重音落在和弦根音上。',
  '进步明显，注意句尾收音要稳，不要越弹越冲。',
]
const TEXTNOTE = ['这次把力度控制住了，但结尾还是有点赶','慢练了一个星期，手指没那么僵了','今天状态一般，但坚持录完了','装饰音还是不稳，老师说的还得多练','第三页转调那里还是容易错']
const SUBMITTEE_COMMENT = ['手别抬太高，想象手腕挂在一根线上','你录一段我看看？也可能是指法问题','同款问题，蹲一个解决办法','试试把节拍器开到 60 慢练','老师说要贴着键面弹','感觉你节奏可能是抢了，先数四拍','换踏板试试半踏板，脚掌虚点','多练一周自然就稳了']
const TECH_COMMENT = ['手腕放松也要保持支架，把力度放指根，下周我帮你看触键','节拍先到 96，把装饰音当十六分音符分拍练','你换踏板晚了半拍，改成抬起-落下一个动作，脚掌虚点就好']
const EXP_COMMENT = ['能坚持就有回报，看成自己的节奏','时间短不重要，贵在每天都碰琴','慢练真的很神奇，我也在试','进步自己最清楚，继续保持']

const LIKE_REPLY_POOL = {
  method: TECH_COMMENT,
  performance: EXP_COMMENT,
  repertoire: EXP_COMMENT,
}

const POSTS = [
  { cat: 'method', title: '哈农高抬指总是掉腕，怎么改？', content: '练哈农时一高抬指手腕就跟着抬，老师说放松但我一放松就塌键，求指条明路。' },
  { cat: 'method', title: '八度琶音声音总是虚的', content: '左手八度琶音到高音区声音发虚，是力度没用对还是转指的问题？' },
  { cat: 'method', title: '装饰音总抢拍子', content: '练习曲颤音老弹不齐，装饰音要当音符而不是装饰，具体怎么数拍子求教。' },
  { cat: 'method', title: '换踏板一直有尾音', content: '延音踏板换不干净，句尾总是糊成一团，是不是抬脚太晚了？' },
  { cat: 'performance', title: '坚持分手慢练真的有用', content: '之前右手快左手乱，老师让我两周只练左手，第三周合手居然对上了。' },
  { cat: 'performance', title: '记录练琴 30 天的变化', content: '每天记下练琴时间，发现自己一天才 20 分钟，调整成分段练习后效率高多了。' },
  { cat: 'repertoire', title: '试录了《彩云追月》副部', content: '好听的曲子真的能让人多练半小时，推荐大家试试这首。' },
  { cat: 'repertoire', title: '《小前奏曲与赋格》值得练', content: '巴赫的小前奏曲与赋格练下来手真的独立了，强烈推荐作复调入门。' },
]

async function loadScores() {
  const { data, error } = await sb.from('scores').select('id,title,published').eq('published', true)
  if (error) { console.error('拉取曲谱失败：', error.message); process.exit(1) }
  const map = new Map()
  for (const r of data || []) {
    const t = (r.title || '').trim()
    if (t && t.length <= 20 && t !== 'origin' && !/^[0-9a-f]{32}/i.test(t) && !map.has(t)) map.set(t, r)
  }
  console.log(`已加载 ${data?.length ?? 0} 首 published 曲谱，可关联标题：${[...map.keys()].join('、')}`)
  if (!map.has('晴天')) console.warn('⚠ 未找到《晴天》，相关任务/练习将跳过')
  return map
}

async function main() {
  const scores = await loadScores()
  const cleanup = process.argv.includes('--cleanup')
  if (cleanup) return runCleanup()
  await writeTeacher()
  await writeStudents()
  await writeClassMembers()
  await writePracticeRecords(scores)
  await writeTasks(scores)
  await writePosts()
}

async function writeTeacher() {
  const { error } = await sb.from('profiles').update({ role: 'teacher', nickname: '教师fc74007b' }).eq('id', TEACHER_ID)
  if (error) { console.error('更新教师失败：', error.message); process.exit(1) }
  console.log('教师已更新：fc74007b → teacher（nickname=教师fc74007b）')
}

async function writeStudents() {
  const rows = Array.from({ length: 15 }, (_, i) => ({
    id: stuId(i + 1), nickname: NAME[i], role: 'student',
    class_name: i < 8 ? '钢琴一班' : '钢琴二班',
  }))
  const { error } = await sb.from('profiles').upsert(rows, { onConflict: 'id' })
  if (error) { console.error('写学生失败：', error.message); process.exit(1) }
  console.log(`学生已写入：${rows.length} 人（一班 ${rows.filter(r=>r.class_name==='钢琴一班').length} / 二班 ${rows.filter(r=>r.class_name==='钢琴二班').length}）`)
}

async function writeClassMembers() {
  const rows = Array.from({ length: 15 }, (_, i) => ({
    class_id: i < 8 ? CLASS_A : CLASS_B, student_id: stuId(i + 1),
  }))
  const { error } = await sb.from('class_members').upsert(rows, { onConflict: 'class_id,student_id' })
  if (error) { console.error('写班级成员失败：', error.message); process.exit(1) }
  console.log(`班级成员已写入：${rows.length} 行`)
}

async function writePracticeRecords(scores) {
  let total = 0
  for (let i = 1; i <= 15; i++) {
    const sid = stuId(i)
    const count = Math.round(rand(8, 20))
    const rows = []
    for (let k = 0; k < count; k++) {
      // 近 30 天，越近越密；始终落在当前时刻之前（今天则取已过时段），避免未来时间戳
      const dayBack = Math.floor(Math.pow(rand(0, 1), 1.6) * 30)
      const d = new Date(now - dayBack * DAY)
      d.setHours(dayBack === 0 ? Math.floor(rand(8, 13)) : Math.floor(rand(16, 22)), Math.floor(rand(0, 60)), Math.floor(rand(0, 60)), 0)
      if (d.getTime() > now) d.setTime(now - rand(1, 6) * 60 * 60 * 1000)
      const score = scores.get(weightedPiece())
      if (!score) continue
      rows.push({
        id: uuid(),
        user_id: sid, score_id: score.id, piece_title: score.title,
        source: 'student',
        practice_date: isoDay(d), started_at: d.toISOString(),
        duration_seconds: Math.round(rand(15, 60)) * 60,
        pause_count: Math.round(rand(0, 4)),
        created_at: d.toISOString(),
      })
    }
    if (rows.length) {
      const { error } = await sb.from('practice_records').insert(rows)
      if (error) { console.error(`学生 ${sid} 练习写入失败：`, error.message); continue }
      total += rows.length
    }
  }
  console.log(`练习记录已写入：${total} 条`)
}

async function writeTasks(scores) {
  for (let k = 0; k < TASKS.length; k++) {
    const def = TASKS[k]
    const score = scores.get(def.scoreTitle)
    if (!score) { console.error(`任务「${def.title}」曲目未命中，跳过`); continue }
    const id = TASK_P + String(k + 1).padStart(2, '0')
    const start = new Date(now - 10 * DAY)
    const end = new Date(now + Math.round(rand(-1, 3) * DAY))
    const { error } = await sb.from('tasks').upsert({
      id, title: def.title, description: def.desc,
      start_at: start.toISOString(), end_at: end.toISOString(),
      audience: 'classes', target_classes: [CLASS_A, CLASS_B], target_student_ids: [],
      score_mode: 'fixed', score_id: score.id,
      requirements: { audio: 'required', video: 'off', record: 'required' },
      closed: false, teacher_id: TEACHER_ID, created_at: start.toISOString(),
    }, { onConflict: 'id' })
    if (error) { console.error(`任务「${def.title}」写入失败：`, error.message); continue }
    await writeSubmissions(id, def.title)
  }
}

async function writeSubmissions(taskId, taskTitle) {
  // 精确选取提交学生：约 75%–85%
  const submitCount = Math.round(15 * rand(0.75, 0.85))
  const pool = Array.from({ length: 15 }, (_, i) => stuId(i + 1)).sort(() => rand(-1, 1))
  const submitters = pool.slice(0, submitCount)
  const gradedCount = Math.round(submitters.length * 0.7)
  let subbed = 0, graded = 0
  for (const sid of submitters) {
    const hasNote = rand(0, 1) < 0.4
    const submittedAt = new Date(now - rand(0, 6) * DAY)
    const id = uuid()
    const { error } = await sb.from('submissions').insert({
      id, task_id: taskId, student_id: sid,
      audio_url: null, audio_file_id: null, video_url: null, video_file_id: null,
      practice_record_id: null, record_text: hasNote ? pick(TEXTNOTE) : null,
      submitted_at: submittedAt.toISOString(),
      grade: null, feedback: null, reviewed_at: null,
    })
    if (error) { console.error(`任务「${taskTitle}」提交失败：`, error.message); continue }
    subbed++
    // 取前 gradedCount 名评阅（约 70%）
    if (graded < gradedCount) {
      const { error: e2 } = await sb.from('submissions')
        .update({ grade: Math.round(rand(85, 98)), feedback: pick(FEEDBACK), reviewed_at: submittedAt.toISOString() })
        .eq('id', id)
      if (e2) console.error('评阅失败：', e2.message)
      else graded++
    }
  }
  console.log(`任务「${taskTitle}」提交 ${subbed} 人 / 评阅 ${graded} 人`)
}

async function writePosts() {
  for (let k = 0; k < POSTS.length; k++) {
    const def = POSTS[k]
    const authorId = stuId(Math.floor(rand(1, 16)))
    const postId = POST_P + String(k + 1).padStart(2, '0')
    const createdAt = new Date(now - rand(0, 29) * DAY)
    const { error } = await sb.from('posts').upsert({
      id: postId, user_id: authorId, title: def.title, content: def.content,
      category: def.cat, ask_teacher: def.cat === 'method', marked_for_lesson: false,
      like_count: 0, created_at: createdAt.toISOString(),
    }, { onConflict: 'id' })
    if (error) { console.error(`帖子「${def.title}」写入失败：`, error.message); continue }
    await writePostDetail(postId, def.cat, createdAt)
  }
}

async function writePostDetail(postId, cat, createdAt) {
  const nComments = Math.round(rand(2, 6))
  const rows = []
  const likes = []
  // 教师回复：一定 1~2 条（显示教师头像标识）
  const teacherReply1 = true
  const teacherReply2 = rand(0, 1) < 0.4
  let tec = 0
  let ti = 0
  for (let i = 0; i < nComments; i++) {
    let userId, content
    if (teacherReply1 && i === Math.floor(rand(0, nComments)) || (teacherReply2 && i === 1)) {
      userId = TEACHER_ID
      content = (LIKE_REPLY_POOL[cat] || TECH_COMMENT)[tec++ % 3]
    } else {
      userId = stuId(Math.floor(rand(1, 16)))
      content = pick(SUBMITTEE_COMMENT)
    }
    const ctime = new Date(createdAt.getTime() + rand(1, 60) * 60 * 1000)
    rows.push({ id: uuid(), post_id: postId, user_id: userId, content, created_at: ctime.toISOString() })
  }
  const likeN = Math.round(rand(3, 8))
  for (let i = 1; i <= 15; i++) likes.push({ post_id: postId, user_id: stuId(i) })
  // 随机选 likeN 人
  const chosen = likes.sort(() => rand(-0.5, 0.5)).slice(0, likeN)

  const { error: eC } = await sb.from('comments').insert(rows)
  if (eC) { console.error(`帖子评论写入失败：`, eC.message); return }
  const { error: eL } = await sb.from('post_likes').insert(chosen)
  if (eL && !/duplicate|already exists/i.test(eL.message)) console.error('点赞写入失败：', eL.message)
  await sb.from('posts').update({ like_count: likeN }).eq('id', postId)
  console.log(`帖子：${rows.length} 评论、${likeN} 赞`)
}

async function runCleanup() {
  const stu = Array.from({ length: 15 }, (_, i) => stuId(i + 1))
  const taskIds = Array.from({ length: 3 }, (_, i) => TASK_P + String(i + 1).padStart(2, '0'))
  const postIds = Array.from({ length: 8 }, (_, i) => POST_P + String(i + 1).padStart(2, '0'))
  const del = async (table, col, vals) => { if (vals.length) { const { error } = await sb.from(table).delete().in(col, vals); if (error) console.error(`清理 ${table} 失败：`, error.message) } }
  // 先删依赖表
  const cids = (await sb.from('comments').select('id').in('post_id', postIds)).data?.map(r => r.id) || []
  await del('comments', 'id', cids)
  await del('post_likes', 'post_id', postIds)
  await del('posts', 'id', postIds)
  const sids = (await sb.from('submissions').select('id').in('task_id', taskIds)).data?.map(r => r.id) || []
  await del('submissions', 'id', sids)
  await del('task_score_assignments', 'task_id', taskIds)
  await del('class_members', 'student_id', stu)
  await del('tasks', 'id', taskIds)
  await del('practice_records', 'user_id', stu)
  await del('profiles', 'id', stu)
  console.log('已删除全部演示数据（学生/任务/练习/帖子/评论/点赞/班级成员/提交）')
  console.log('（fc74007b 教师角色未回退，若需还原请手动改回 role=student）')
}

main().catch(e => { console.error('脚本失败：', e); process.exit(1) })