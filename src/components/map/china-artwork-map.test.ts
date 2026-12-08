import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chinaMapPoint } from '../../lib/china-map'
import { CHINA_ARTWORK_SIZE, chinaArtworkPoint } from './china-artwork-map'

test('Chinese map landmarks align with the illustrated Hainan and Taiwan islands', () => {
  for (const [longitude, latitude, pixelX, pixelY] of [[109.7, 19.2, 1048, 816], [120.95, 23.7, 1282, 736]]) {
    const point = chinaArtworkPoint(chinaMapPoint(longitude, latitude), 'stored')
    assert.ok(Math.abs(point.x * CHINA_ARTWORK_SIZE.width / 100 - pixelX) < 0.01)
    assert.ok(Math.abs(point.y * CHINA_ARTWORK_SIZE.height / 100 - pixelY) < 0.01)
  }
})

test('placing a musician on the illustration preserves the clicked location after saving', () => {
  for (let x = 0; x <= 100; x += 2) {
    for (let y = 0; y <= 100; y += 2) {
      const stored = chinaArtworkPoint({ x, y }, 'artwork')
      const displayed = chinaArtworkPoint(stored, 'stored')
      assert.ok(Math.abs(displayed.x - x) < 1e-7 && Math.abs(displayed.y - y) < 1e-7)
    }
  }
})
