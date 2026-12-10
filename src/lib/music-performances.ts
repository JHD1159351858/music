import type { ExplanationResource } from './score-explanation'

type Recording = { kind: 'video' | 'official'; title: string; url: string }
type Work = { composers: string[]; titles: string[]; recordings: Recording[] }
const cctv = (title: string, path: string): Recording => ({ kind: 'video', title, url: 'https://tv.cctv.com/' + path + '.shtml' })

const works: Work[] = [
  { composers: ['贝多芬', '路德维希·范·贝多芬', 'Beethoven', 'Ludwig van Beethoven'], titles: ['月光奏鸣曲', '月光奏鸣曲第一乐章', 'Moonlight Sonata', 'Moonlight Sonata I'], recordings: [
    cctv('冯冠宇 · 贝多芬《月光奏鸣曲》第一乐章', '2022/07/22/VIDERdABnyvprezud4dh46OF220722'),
  ] },
  { composers: ['肖邦', '萧邦', '弗里德里克·肖邦', 'Chopin', 'Frédéric Chopin'], titles: ['降E大调夜曲'], recordings: [
    cctv('盛原 · 肖邦《降E大调夜曲》', '2023/12/07/VIDEnetl27CmDtiDQtkxo3yG231207'),
  ] },
  { composers: ['肖邦', '萧邦', 'Chopin', 'Frédéric Chopin'], titles: ['降E大调夜曲 Op.9 No.2', 'Nocturne in E flat major Op.9 No.2', 'Nocturne Op.9 No.2'], recordings: [
    { kind: 'video', title: '肖邦研究院 · 希什金演奏《夜曲》Op.9 No.2', url: 'https://www.youtube.com/watch?v=JVBzE0mUlSs' },
  ] },
  { composers: ['贺绿汀', 'He Luting'], titles: ['牧童短笛', "The Cowherd’s Flute"], recordings: [
    cctv('王羽佳 · 《牧童短笛》（节目第七首）', '2011/08/26/VIDE4N450gacTZNMUMNXraV3110826'),
    cctv('席盈盈 · 《牧童短笛》（节目第二首）', '2019/03/04/VIDEZOQdm5QvRPKuoaoW49jo190304'),
  ] },
  { composers: ['德彪西', 'Claude Debussy', 'Debussy'], titles: ['月光', 'Clair de lune'], recordings: [
    cctv('尹一迦 · 德彪西《月光》', '2020/10/15/VIDEX8nUXAweKDsND1UmCfl8201015'),
  ] },
  { composers: ['郑律成', 'Zheng Lücheng'], titles: ['延安颂'], recordings: [
    cctv('余隆、中国爱乐乐团与合唱团 · 《延安颂》', '2025/01/02/VIDEQqf6QAGvFFgUnouJgd3G250102'),
    cctv('姜帅等 · 《延安颂》弦乐四重奏版', '2024/01/05/VIDEVCmDeiTEpsdYzAeesTlE240105'),
  ] },
  { composers: ['华彦钧', '阿炳', '华彦钧（阿炳）'], titles: ['二泉映月'], recordings: [
    cctv('金玥、吴琳 · 《二泉映月》二胡与箜篌', '2021/10/24/VIDEds1mIbjEILXthhMvEjfK211024'),
  ] },
  { composers: ['刘天华'], titles: ['光明行'], recordings: [
    cctv('夏小汤、中国广播民族乐团 · 《光明行》', '2024/02/17/VIDEINP9O4iJg3A9C0xHuHb1240217'),
  ] },
  { composers: ['巴赫', '约翰·塞巴斯蒂安·巴赫', 'Johann Sebastian Bach', 'J. S. Bach', 'Bach'], titles: ['哥德堡变奏曲', '哥德堡变奏曲咏叹调', 'Goldberg Variations', 'Goldberg Variations Aria'], recordings: [
    { kind: 'official', title: 'Kimiko Ishizaka · 巴赫《哥德堡变奏曲》咏叹调录音', url: 'https://commons.wikimedia.org/wiki/File:Goldberg_Variations_01_Aria.ogg' },
  ] },
]

function key(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

export function performances(title: string, composer: string): Recording[] {
  const name = key(composer)
  const piece = key(title)
  if (!name && (!piece || piece.length < 3)) return []
  return works.filter(work => (!name || work.composers.some(alias => key(alias) === name)) &&
    (!piece || work.titles.some(alias => key(alias) === piece))).flatMap(work => work.recordings)
}

export function searchPerformance(title: string, composer: string): ExplanationResource {
  const query = [composer, title, '演奏'].filter(Boolean).join(' ')
  return { kind: 'search', title: '在哔哩哔哩搜索相关演奏', url: 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(query) }
}

export function performanceQuestion(question: string, composer: string): ExplanationResource[] {
  const quoted = /《([^》]{1,120})》/u.exec(question)?.[1]
  const text = key(question)
  const named = works.flatMap(work => work.composers).sort((a, b) => b.length - a.length).find(name => text.includes(key(name))) || composer
  const match = quoted || works.flatMap(work => work.titles).sort((a, b) => b.length - a.length)
    .find(title => key(title).length > 2 && text.includes(key(title))) || ''
  if (!named && !match) return []
  // A movement or opus in the question narrows a quoted or partially matched title.
  const qualifier = /第[一二三四五六七八九十\d]+乐章|op\.?\s*\d+(?:\s*[,，/-]?\s*(?:no\.?\s*)?\d+)?/iu.exec(question)?.[0]
  const title = match && qualifier && !key(match).includes(key(qualifier)) ? match + ' ' + qualifier : match
  return [...performances(title, named), searchPerformance(title, named)]
}
