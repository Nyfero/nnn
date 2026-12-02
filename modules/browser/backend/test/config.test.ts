import test from 'node:test'
import assert from 'node:assert/strict'
import { loadConfig } from '../src/config'

test('loadConfig : valeurs par défaut', () => {
  assert.deepEqual(loadConfig({}), {
    slots: 2,
    maxTabs: 3,
    idleMinutes: 3,
    maxMinutes: 120,
    containerPrefix: 'myprout-browser-slot-',
  })
})

test('loadConfig : valeurs lues dans l’environnement', () => {
  const cfg = loadConfig({
    BROWSER_SLOTS: '4',
    BROWSER_MAX_TABS: '5',
    BROWSER_IDLE_MINUTES: '10',
    BROWSER_MAX_MINUTES: '60',
    BROWSER_CONTAINER_PREFIX: 'nav-',
  })
  assert.deepEqual(cfg, { slots: 4, maxTabs: 5, idleMinutes: 10, maxMinutes: 60, containerPrefix: 'nav-' })
})

test('loadConfig : une valeur invalide reprend la valeur par défaut', () => {
  for (const bad of ['0', '-1', '1.5', 'abc', '21', ' ', 'Infinity']) {
    assert.equal(loadConfig({ BROWSER_SLOTS: bad }).slots, 2, `slots ${bad}`)
    assert.equal(loadConfig({ BROWSER_MAX_TABS: bad }).maxTabs, 3, `tabs ${bad}`)
  }
  assert.equal(loadConfig({ BROWSER_MAX_MINUTES: '4' }).maxMinutes, 120)
  assert.equal(loadConfig({ BROWSER_IDLE_MINUTES: '61' }).idleMinutes, 3)
})

test('loadConfig : préfixe de conteneur restreint (pas de chemin injecté vers l’API Docker)', () => {
  for (const bad of ['', '../x', 'a/b', 'a b', 'a?b', '-x']) {
    assert.equal(loadConfig({ BROWSER_CONTAINER_PREFIX: bad }).containerPrefix, 'myprout-browser-slot-', bad)
  }
})
