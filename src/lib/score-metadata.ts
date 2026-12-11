import { CHINA_COMPOSERS, EUROPE_COMPOSERS, type Composer } from './composers'

// 引导页的题名与作曲者常缺失：导出工具（MuseScore、Finale）经常不写 work-title / creator，
// 只留下形如 “mozart-12-variations-on-ah-vous-dirai-je-maman-k265.mxl” 的文件名。
// 这里用文件名 + 音乐史年表（277 位作曲家）做可核验的补全，推断结果必须标注来源。
export const allComposers: Composer[] = [...CHINA_COMPOSERS, ...EUROPE_COMPOSERS]

function latin(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

const aliasCache = new Map<string, string[]>()

function composerAliases(composer: Composer): string[] {
  const cached = aliasCache.get(composer.id)
  if (cached) return cached
  const aliases = new Set<string>()
  const add = (value: string | null | undefined) => {
    const text = value?.trim()
    if (!text) return
    const normalized = latin(text).replace(/[^a-z\u4e00-\u9fff\s.·-]/g, ' ').replace(/\s+/g, ' ').trim()
    if (!normalized) return
    // 中文以两字即可识别（巴赫、萧邦），拉丁别名过短会误命中普通单词。
    aliases.add(normalized)
    const parts = normalized.split(' ').filter(part => part.length >= 3)
    if (parts.length > 1) aliases.add(parts[parts.length - 1])
  }
  add(composer.id.replace(/[-_]+/g, ' '))
  add(composer.name)
  add(composer.almanac?.originalName)
  // 过滤在排序（按长度降序移除）之前做，长别名先移除才不会把 “ludwig van” 剩在标题里。
  const list = [...aliases].filter(alias => alias.length >= (/\p{Script=Han}/u.test(alias) ? 2 : 3)).sort((left, right) => right.length - left.length)
  aliasCache.set(composer.id, list)
  return list
}

// 同名作曲家（莫扎特父子、巴赫家族）靠年表星级与手写条目优先，避免把作品算到同名亲属头上。
function composerRank(composer: Composer): number {
  const importance = composer.almanac?.importance ?? ''
  const stars = composer.almanac ? (importance.match(/★/g)?.length ?? 0) : 3
  return stars * 100 - composer.id.length
}

function normalizedWords(value: string): string {
  return ` ${latin(value).replace(/[-_.,;:()[\]]+/g, ' ').replace(/\s+/g, ' ').trim()} `
}

export function matchComposer(value: string | null | undefined): Composer | null {
  if (!value) return null
  const words = normalizedWords(value)
  const matched = allComposers.filter(composer => composerAliases(composer).some(alias => words.includes(` ${alias} `)))
  if (matched.length < 2) return matched[0] ?? null
  return matched.sort((left, right) => composerRank(right) - composerRank(left))[0]
}

const workNumberPattern = /(?:^|\s)(kv|k|op|bwv|woo|hob|d)\.?\s?(\d{1,4}[a-z]?)(?=$|\s)/i
const workNumberLabels: Record<string, (value: string) => string> = {
  kv: value => `K. ${value}`, k: value => `K. ${value}`, bwv: value => `BWV ${value}`, woo: value => `WoO ${value}`,
  op: value => `Op. ${value}`, hob: value => `Hob. ${value}`, d: value => `D. ${value}`,
}

function stripExtension(name: string): string {
  return name.replace(/\.[a-z0-9]{1,8}$/i, '')
}

function titleCase(value: string): string {
  const words = value.split(' ').filter(Boolean)
  if (!words.length) return value
  const minor = /^(?:on|of|the|a|an|and|in|for|de|di|la|le|les|des|du|pour|van|von)$/i
  return words.map((word, index) => index === 0 || !minor.test(word)
    ? word.charAt(0).toUpperCase() + word.slice(1)
    : word).join(' ')
}

export interface ScoreIdentity {
  title: string | null
  composer: string | null
  // score：谱面自带元数据；file-name：由文件名与年表匹配推出，需要在界面上说明来源。
  basis: 'score' | 'file-name' | null
  composerRecord: Composer | null
}

export function guessScoreIdentity(input: { title?: string | null; composer?: string | null; fileName?: string | null }): ScoreIdentity {
  const title = input.title?.trim() || null
  const composer = input.composer?.trim() || null
  let basis: ScoreIdentity['basis'] = title && composer ? 'score' : null
  let composerRecord: Composer | null = null
  if (!input.fileName || (title && composer)) return { title, composer, basis, composerRecord }

  const words = stripExtension(input.fileName).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!words) return { title, composer, basis, composerRecord }
  composerRecord = matchComposer(words)
  let nextComposer = composer
  if (!nextComposer && composerRecord) {
    nextComposer = composerRecord.name
    basis = 'file-name'
  }
  if (title) return { title, composer: nextComposer, basis, composerRecord }

  const workNumber = words.match(workNumberPattern)
  const label = workNumber ? workNumberLabels[workNumber[1].toLowerCase()](workNumber[2]) : null
  // 两侧补空格再做整词替换，否则位于开头的作曲家名（“mozart 12 variations…”）删不掉。
  let remainder = ` ${latin(words)} `
  for (const alias of composerRecord ? composerAliases(composerRecord) : []) remainder = remainder.split(` ${alias} `).join(' ')
  if (workNumber) remainder = remainder.replace(workNumber[0], ' ')
  const cleaned = titleCase(remainder.replace(/\s+/g, ' ').trim())
  const generic = /^(?:test|demo|untitled|sample|music|score|track|temp|未命名|无标题|新建)(?:\s\d+)?$/i
  if (cleaned.length >= 2 && !generic.test(cleaned)) return { title: `${cleaned}${label ? `（${label}）` : ''}`, composer: nextComposer, basis: 'file-name', composerRecord }
  if (label) return { title: `作品 ${label}`, composer: nextComposer, basis: 'file-name', composerRecord }
  return { title, composer: nextComposer, basis, composerRecord }
}
