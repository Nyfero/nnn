import test from 'node:test'
import assert from 'node:assert/strict'
import { deviceIcon, formatDate, formatDateTime } from '../src/utils/devices.js'

test('deviceIcon : téléphone, tablette ou ordinateur selon le nom', () => {
  assert.equal(deviceIcon('Safari sur iOS'), 'smartphone')
  assert.equal(deviceIcon('Chrome sur Android'), 'smartphone')
  assert.equal(deviceIcon('Chrome sur iPadOS'), 'tablet')
  assert.equal(deviceIcon('Firefox sur Windows'), 'computer')
  assert.equal(deviceIcon(undefined), 'computer')
})

test('formatDate / formatDateTime : dates en français, heure locale', () => {
  const iso = new Date(2026, 11, 4, 13, 36).toISOString()
  assert.equal(formatDate(iso), '4 décembre 2026')
  assert.equal(formatDateTime(iso), '4 décembre 2026 à 13:36')
})
