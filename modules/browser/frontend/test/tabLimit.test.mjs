// Logique de l'extension Chromium qui limite les onglets (modules/browser/chromium/tab-limit)
import test from 'node:test'
import assert from 'node:assert/strict'
import { badgeText, decide, DEFAULT_MAX_TABS, parseMaxTabs } from '../../chromium/tab-limit/limit.js'

test('parseMaxTabs : valeur de config.json, bornée', () => {
  assert.equal(parseMaxTabs({ maxTabs: 5 }), 5)
  assert.equal(parseMaxTabs({ maxTabs: 1 }), 1)
  assert.equal(parseMaxTabs({ maxTabs: 20 }), 20)
  for (const bad of [null, undefined, {}, { maxTabs: 0 }, { maxTabs: 21 }, { maxTabs: '4' }, { maxTabs: 2.5 }]) {
    assert.equal(parseMaxTabs(bad), DEFAULT_MAX_TABS, JSON.stringify(bad))
  }
})

test('decide : sous la limite, rien ne se passe', () => {
  assert.deepEqual(decide({ id: 1 }, 1, 3), { close: false })
  assert.deepEqual(decide({ id: 3 }, 3, 3), { close: false })
})

test('decide : au-delà, l’onglet est fermé', () => {
  assert.deepEqual(decide({ id: 4 }, 4, 3), { close: true, reopen: null })
})

test('decide : un lien ouvert dans un nouvel onglet s’ouvre dans l’onglet d’origine', () => {
  assert.deepEqual(decide({ id: 4, openerTabId: 2, pendingUrl: 'https://example.com/a' }, 4, 3), {
    close: true,
    reopen: { tabId: 2, url: 'https://example.com/a' },
  })
})

test('decide : pas de réouverture pour une page interne ou sans onglet d’origine', () => {
  assert.equal(decide({ id: 4, openerTabId: 2, pendingUrl: 'chrome://newtab/' }, 4, 3).reopen, null)
  assert.equal(decide({ id: 4, openerTabId: 2, pendingUrl: 'javascript:alert(1)' }, 4, 3).reopen, null)
  assert.equal(decide({ id: 4, pendingUrl: 'https://example.com' }, 4, 3).reopen, null)
})

test('badgeText : onglets ouverts / maximum', () => {
  assert.equal(badgeText(2, 3), '2/3')
  assert.equal(badgeText(5, 3), '3/3')
})
