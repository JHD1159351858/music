import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advanceSpeechReminder, classifyPracticeSound, INITIAL_SPEECH_REMINDER } from './practice-sound'

test('sound categories use model evidence and distinguish piano, speech, overlap and unknown', () => {
  assert.equal(classifyPracticeSound([{ categoryName: 'Speech', score: .86 }]), 'speech')
  assert.equal(classifyPracticeSound([{ categoryName: 'Piano', score: .72 }]), 'piano')
  assert.equal(classifyPracticeSound([{ categoryName: 'Speech', score: .86 }, { categoryName: 'Piano', score: .72 }]), 'mixed')
  assert.equal(classifyPracticeSound([{ categoryName: 'Silence', score: .95 }]), 'unknown')
  assert.equal(classifyPracticeSound([{ categoryName: 'Speech', score: .12 }, { categoryName: 'Piano', score: .08 }]), 'unknown')
  assert.equal(classifyPracticeSound([{ categoryName: 'Speech', score: .9 }, { categoryName: 'Music', score: .8 }]), 'unknown')
})

test('thirty continuous seconds of speech trigger one reminder until piano is heard', () => {
  const before = advanceSpeechReminder(INITIAL_SPEECH_REMINDER, 'speech', 29_000)
  assert.equal(before.remind, false)
  const reached = advanceSpeechReminder(before.state, 'speech', 1000)
  assert.equal(reached.remind, true)
  assert.equal(advanceSpeechReminder(reached.state, 'speech', 60_000).remind, false)
  const reset = advanceSpeechReminder(reached.state, 'piano', 1000)
  assert.equal(advanceSpeechReminder(reset.state, 'speech', 30_000).remind, true)
})

test('silence, uncertain sound and pause break continuous speech without rearming a shown reminder', () => {
  const before = advanceSpeechReminder(INITIAL_SPEECH_REMINDER, 'speech', 29_000)
  const silence = advanceSpeechReminder(before.state, 'unknown', 1000)
  assert.equal(advanceSpeechReminder(silence.state, 'speech', 1000).remind, false)
  const shown = advanceSpeechReminder(INITIAL_SPEECH_REMINDER, 'speech', 30_000)
  for (const status of ['unknown', 'paused'] as const) {
    const interrupted = advanceSpeechReminder(shown.state, status, 60_000)
    assert.equal(interrupted.state.speechMs, 0)
    assert.equal(advanceSpeechReminder(interrupted.state, 'speech', 60_000).remind, false)
  }
})

test('overlapping piano and speech resets the speech streak and permits the next reminder', () => {
  const shown = advanceSpeechReminder(INITIAL_SPEECH_REMINDER, 'speech', 30_000)
  const overlap = advanceSpeechReminder(shown.state, 'mixed', 1000)
  assert.equal(overlap.remind, false)
  assert.equal(overlap.state.speechMs, 0)
  assert.equal(advanceSpeechReminder(overlap.state, 'speech', 30_000).remind, true)
})
