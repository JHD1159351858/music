import assert from 'node:assert/strict'
import { test } from 'node:test'
import { musicTerm } from './music-terms'

test('music domain terms show Chinese with the original English once', () => {
  assert.equal(musicTerm('G major'), 'G大调（G major）')
  assert.equal(musicTerm('E-minor seventh chord'), 'E小七和弦（E-minor seventh chord）')
  assert.equal(musicTerm('D dorian'), 'D多利亚调式（D dorian）')
  assert.equal(musicTerm('Major Third with octave doublings'), '大三度加八度重复（Major Third with octave doublings）')
  assert.equal(musicTerm(null), '未识别')
})

test('music21 intervals, inversions and uncommon numbered names keep their original spelling', () => {
  assert.equal(musicTerm('Major Triad'), '大三和弦（Major Triad）')
  assert.equal(musicTerm('Major Thirteenth above Eb'), '以 Eb 为低音的大十三度（Major Thirteenth above Eb）')
  assert.equal(musicTerm('German augmented sixth chord in root position'), '德国增六和弦原位（German augmented sixth chord in root position）')
  assert.equal(musicTerm('enharmonic equivalent to minor triad above D'), '以 D 为低音的小三和弦的等音结构（enharmonic equivalent to minor triad above D）')
  assert.equal(musicTerm('forte class 6-36B above C#'), '以 C# 为低音的福特音级集合 6-36B（forte class 6-36B above C#）')
  assert.equal(musicTerm('2 semitones above D#'), '以 D# 为低音的2 个半音（2 semitones above D#）')
  assert.equal(musicTerm('同时发声音高切片中：major triad 65次；note 2次'), '同时发声音高切片中：大三和弦（major triad） 65次；单音（note） 2次')
})
