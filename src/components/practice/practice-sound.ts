export type PracticeSound = 'speech' | 'piano' | 'mixed' | 'unknown'
export interface SoundCategory { categoryName: string; score: number }
export interface SpeechReminder { speechMs: number; notified: boolean }
export const INITIAL_SPEECH_REMINDER: SpeechReminder = { speechMs: 0, notified: false }

const speechLabels = new Set(['Speech', 'Child speech, kid speaking', 'Conversation', 'Narration, monologue', 'Speech synthesizer', 'Whispering'])
const pianoLabels = new Set(['Piano', 'Electric piano'])

export function classifyPracticeSound(categories: readonly SoundCategory[]): PracticeSound {
  const speech = categories.some(category => speechLabels.has(category.categoryName) && category.score >= .5)
  const piano = categories.some(category => pianoLabels.has(category.categoryName) && category.score >= .25)
  if (piano) return speech ? 'mixed' : 'piano'
  const otherMusic = categories.some(category => category.categoryName === 'Music' && category.score >= .25)
  return speech && !otherMusic ? 'speech' : 'unknown'
}

export function advanceSpeechReminder(previous: SpeechReminder, sound: PracticeSound | 'paused', durationMs: number): { state: SpeechReminder; remind: boolean } {
  if (sound === 'piano' || sound === 'mixed') return { state: INITIAL_SPEECH_REMINDER, remind: false }
  if (sound !== 'speech') return { state: { speechMs: 0, notified: previous.notified }, remind: false }
  const speechMs = Math.min(30_000, previous.speechMs + durationMs)
  const remind = speechMs >= 30_000 && !previous.notified
  return { state: { speechMs, notified: previous.notified || remind }, remind }
}
