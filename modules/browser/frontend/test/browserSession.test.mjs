import test from 'node:test'
import assert from 'node:assert/strict'
import { availabilityLabel, limitsLabel, remainingLabel, userLabel } from '../src/utils/browserSession.js'

const now = Date.parse('2026-12-02T10:00:00Z')

test('remainingLabel : heures et minutes', () => {
  assert.equal(remainingLabel('2026-12-02T11:05:30Z', now), '1 h 05')
  assert.equal(remainingLabel('2026-12-02T10:12:00Z', now), '12 min')
  assert.equal(remainingLabel('2026-12-02T10:00:30Z', now), "moins d'une minute")
  assert.equal(remainingLabel('2026-12-02T09:00:00Z', now), "moins d'une minute")
  assert.equal(remainingLabel('pas une date', now), "moins d'une minute")
})

test('availabilityLabel : places libres', () => {
  assert.equal(availabilityLabel(0, 2), 'Tous les navigateurs sont occupés')
  assert.equal(availabilityLabel(1, 2), '1 navigateur libre sur 2')
  assert.equal(availabilityLabel(2, 2), '2 navigateurs libres sur 2')
  assert.equal(availabilityLabel(1, undefined), '')
})

test('limitsLabel : rappel des limites', () => {
  assert.equal(
    limitsLabel({ max_tabs: 3, idle_minutes: 3 }),
    '3 onglets au maximum · session fermée après 3 min sans cette page ouverte'
  )
  assert.match(limitsLabel({ max_tabs: 1, idle_minutes: 5 }), /^1 onglet au maximum/)
  assert.equal(limitsLabel(null), '')
})

test('userLabel : nom, e-mail ou numéro', () => {
  const users = [
    { user_id: 1, firstName: 'Ada', lastName: 'Lovelace', email: 'a@example.com' },
    { user_id: 2, firstName: '', lastName: '', email: 'b@example.com' },
  ]
  assert.equal(userLabel(users, 1), 'Ada Lovelace')
  assert.equal(userLabel(users, 2), 'b@example.com')
  assert.equal(userLabel(users, 3), 'Utilisateur n°3')
  assert.equal(userLabel([], 4), 'Utilisateur n°4')
})
