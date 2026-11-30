const musicTerms: Array<[string, string]> = [
  ['incomplete major-seventh chord', '不完整大七和弦'], ['incomplete minor-seventh chord', '不完整小七和弦'],
  ['incomplete half-diminished seventh chord', '不完整半减七和弦'],
  ['Italian augmented sixth chord', '意大利增六和弦'], ['French augmented sixth chord', '法国增六和弦'],
  ['German augmented sixth chord', '德国增六和弦'], ['Swiss augmented sixth chord', '瑞士增六和弦'],
  ['in root position', '原位'], ['in first inversion', '第一转位'], ['in second inversion', '第二转位'], ['in third inversion', '第三转位'],
  ['half-diminished seventh chord', '半减七和弦'], ['diminished seventh chord', '减七和弦'],
  ['dominant seventh chord', '属七和弦'], ['major seventh chord', '大七和弦'], ['minor seventh chord', '小七和弦'],
  ['augmented triad', '增三和弦'], ['diminished triad', '减三和弦'],
  ['major triad', '大三和弦'], ['minor triad', '小三和弦'], ['quartal trichord', '四度三音和弦'],
  ['tritone-fourth', '三全音与四度'],
  ['augmented major seventh chord', '增大七和弦'], ['minor major seventh chord', '小大七和弦'],
  ['incomplete dominant-seventh chord', '不完整属七和弦'], ['incomplete major triad', '不完整大三和弦'], ['incomplete minor triad', '不完整小三和弦'],
  ['suspended fourth triad', '挂四和弦'], ['suspended second triad', '挂二和弦'], ['chromatic trichord', '半音三音组'],
  ['power chord', '强力和弦'], ['whole tone scale', '全音音阶'], ['chromatic scale', '半音音阶'],
  ['dominant-ninth', '属九和弦'], ['major-ninth chord', '大九和弦'], ['minor-ninth chord', '小九和弦'],
  ['augmented seventh chord', '增七和弦'], ['major-minor trichord', '大小三音组'], ['minor trichord', '小三音组'],
  ['chromatic trimirror', '半音对称三音组'], ['whole-tone trichord', '全音三音组'], ['phrygian trichord', '弗里几亚三音组'],
  ['lydian tetrachord', '利底亚四音列'], ['phrygian tetrachord', '弗里几亚四音列'], ['harmonic minor tetrachord', '和声小调四音列'],
  ['all-interval tetrachord', '全音程四音集合'], ['quartal tetramirror', '四度对称四音组'],
  ['chromatic tetramirror', '半音对称四音组'], ['whole-tone tetramirror', '全音对称四音组'],
  ['note', '单音'], ['multiple octaves', '多重八度'], ['enharmonic octaves', '等音八度'], ['enharmonic unison', '等音同度'],
  ['perfect double-octave', '纯双八度'], ['microtonal chord', '微分音和弦'],
  ['unison with octave doublings', '同度加八度重复'], ['single note', '单音'], ['with octave doublings', '加八度重复'],
  ['octave', '八度'], ['unison', '同度'], ['dorian', '多利亚调式'], ['phrygian', '弗里几亚调式'],
  ['lydian', '利底亚调式'], ['mixolydian', '混合利底亚调式'], ['aeolian', '自然小调式'],
  ['ionian', '自然大调式'], ['locrian', '洛克里亚调式'], ['major', '大调'], ['minor', '小调'],
]

const translations = new Map(musicTerms.map(([english, chinese]) => [english.toLowerCase(), chinese]))
const intervalSizes: Record<string, string> = {
  unison: '同', second: '二', third: '三', fourth: '四', fifth: '五', sixth: '六', seventh: '七', octave: '八',
  ninth: '九', tenth: '十', eleventh: '十一', twelfth: '十二', thirteenth: '十三', fourteenth: '十四', fifteenth: '十五',
}
const intervalQualities: Record<string, string> = { perfect: '纯', major: '大', minor: '小', diminished: '减', augmented: '增' }
for (const [quality, qualifier] of Object.entries(intervalQualities)) {
  for (const [size, ordinal] of Object.entries(intervalSizes)) translations.set(quality + ' ' + size, qualifier + ordinal + '度')
}
const termPattern = new RegExp('\\b(?:' + [...translations.keys()].sort((a, b) => b.length - a.length).join('|') + ')\\b', 'gi')

function translatePhrase(original: string): string {
  if (/^[A-G][b#]?\d?$/i.test(original)) return original
  // music21 uses “above” for a bass note. The prefix of “C-major triad” describes its root.
  const bass = original.match(/ above ([A-G][b#]*)$/i)
  const name = bass ? original.slice(0, bass.index) : original
  let chinese = name.replace(/\bforte class (\d+-\d+[AB]?)/gi, '福特音级集合 $1')
    .replace(/\b(\d+) semitones?\b/gi, '$1 个半音')
    .replace(termPattern, term => translations.get(term.toLowerCase()) ?? term)
    .replace(/^([A-G][b#]*)[- ](?=[\u3400-\u9fff])/i, '$1')
    .replace(/(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '')
    .replace(/^enharmonic (?:equivalent )?to (.+)$/i, '$1的等音结构')
  if (chinese === name) return original
  if (bass) chinese = '以 ' + bass[1] + ' 为低音的' + chinese
  return chinese + '（' + original + '）'
}

export function musicTerm(value: string | null | undefined): string {
  if (!value) return '未识别'
  return value.replace(/(?:\d+ semitones?|[A-Za-z][A-Za-z#]*)(?:[ -](?:[A-Za-z][A-Za-z#]*|\d+-\d+[AB]?))*/gi, translatePhrase)
}
