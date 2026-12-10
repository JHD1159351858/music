import { pinyin } from 'pinyin-pro'
import type { Composer } from './composers'

const aliases: Record<string, string[]> = {
  chopin: ['萧邦', '蕭邦'], mozart: ['莫札特'], bach: ['巴哈'], debussy: ['德布西'],
  stravinsky: ['史特拉汶斯基'], beethoven: ['貝多芬'], gershwin: ['盖希文'],
  boji: ['伯牙', '俞伯牙'], zhenglvcheng: ['郑富恩'],
}

function normalize(text: string) {
  return text.normalize('NFKD').replace(/u\u0308/gi, 'v').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s·・.'’（）()-]/g, '')
}
function pronunciation(name: string) {
  return normalize(pinyin(name, { toneType: 'none' }))
}

export function musicianSearchIndex(people: Composer[]) {
  return people.map(person => {
    const row = person.almanac
    const names = [person.name, row?.name, row?.originalName, ...(aliases[person.id] ?? [])].filter((name): name is string => !!name)
    return { person, names: names.map(normalize), sounds: names.map(pronunciation),
      details: [row?.period, row?.country, row?.role, row?.school, row?.works, person.works, person.region].filter(Boolean).map(value => normalize(value!)) }
  })
}

export function searchMusicians(index: ReturnType<typeof musicianSearchIndex>, query: string, era: string) {
  if (!query.trim()) return index.filter(row => row.person.era === era).map(row => row.person)
  const term = normalize(query)
  if (!term) return []
  const sound = pronunciation(query)
  return index.map(row => {
    const rank = row.names.includes(term) ? 0 : row.names.some(name => name.includes(term)) ? 1 :
      row.sounds.some(name => sound && name.includes(sound)) ? 2 : row.details.some(value => value.includes(term)) ? 3 : 4
    return { person: row.person, rank }
  }).filter(result => result.rank < 4).sort((a, b) => a.rank - b.rank).map(result => result.person)
}
