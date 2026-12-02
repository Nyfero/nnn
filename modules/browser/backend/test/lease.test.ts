import test from 'node:test'
import assert from 'node:assert/strict'
import { loadConfig } from '../src/config'
import {
  cookieOptions,
  expiresAt,
  hashToken,
  isExpired,
  leaseView,
  newToken,
  parseScreenSlot,
  pickFreeSlot,
  readCookie,
  TOKEN,
} from '../src/utils/lease'

const cfg = loadConfig({ BROWSER_SLOTS: '2', BROWSER_IDLE_MINUTES: '3', BROWSER_MAX_MINUTES: '120' })
const at = (iso: string) => new Date(iso)
const lease = (started: string, seen: string) => ({
  slot: 1,
  user_id: 7,
  started_at: at(started),
  last_seen_at: at(seen),
})

test('pickFreeSlot : premier emplacement libre, null si tout est pris', () => {
  assert.equal(pickFreeSlot(2, []), 1)
  assert.equal(pickFreeSlot(2, [1]), 2)
  assert.equal(pickFreeSlot(3, [2, 1]), 3)
  assert.equal(pickFreeSlot(2, [1, 2]), null)
  assert.equal(pickFreeSlot(2, [1, 1, 2]), null)
})

test('pickFreeSlot : ignore les emplacements hors limites', () => {
  assert.equal(pickFreeSlot(1, [2, 3]), 1)
})

test('expiresAt : inactivité (dernier signe de vie + idle)', () => {
  const l = lease('2026-12-02T10:00:00Z', '2026-12-02T10:30:00Z')
  assert.equal(expiresAt(l, cfg).toISOString(), '2026-12-02T10:33:00.000Z')
})

test('expiresAt : durée maximale atteinte même si la page est active', () => {
  const l = lease('2026-12-02T10:00:00Z', '2026-12-02T11:59:30Z')
  assert.equal(expiresAt(l, cfg).toISOString(), '2026-12-02T12:00:00.000Z')
})

test('isExpired : bornes', () => {
  const l = lease('2026-12-02T10:00:00Z', '2026-12-02T10:00:00Z')
  assert.equal(isExpired(l, cfg, at('2026-12-02T10:02:59Z')), false)
  assert.equal(isExpired(l, cfg, at('2026-12-02T10:03:00Z')), true)
})

test('leaseView : URL de l’écran et fin maximale, sans jeton', () => {
  const v = leaseView(lease('2026-12-02T10:00:00Z', '2026-12-02T10:00:00Z'), cfg)
  assert.deepEqual(v, {
    slot: 1,
    url: '/browser/screen/1/',
    started_at: '2026-12-02T10:00:00.000Z',
    ends_at: '2026-12-02T12:00:00.000Z',
  })
})

test('parseScreenSlot : emplacements valides', () => {
  assert.equal(parseScreenSlot('/browser/screen/1/', 2), 1)
  assert.equal(parseScreenSlot('/browser/screen/2/websocket?x=1', 2), 2)
  assert.equal(parseScreenSlot('/browser/screen/2', 2), 2)
  assert.equal(parseScreenSlot('/browser/screen/12/', 20), 12)
})

test('parseScreenSlot : refuse les autres chemins et les emplacements hors limites', () => {
  const bad = [
    undefined,
    '',
    '/browser/screen/',
    '/browser/screen/0/',
    '/browser/screen/3/',
    '/browser/screen/01/',
    '/browser/screen/1a/',
    '/browser/screen/123/',
    '/browser/screen/-1/',
    '/browser/',
    '/api/browser/screen/1/',
    '//browser/screen/1/',
    'http://evil/browser/screen/1/',
  ]
  for (const uri of bad) assert.equal(parseScreenSlot(uri, 2), null, `devrait refuser ${String(uri)}`)
})

test('readCookie : trouve le cookie demandé parmi d’autres', () => {
  assert.equal(readCookie('a=1; mp_browser=abc; b=2', 'mp_browser'), 'abc')
  assert.equal(readCookie('mp_browser=abc', 'mp_browser'), 'abc')
  assert.equal(readCookie('x_mp_browser=abc', 'mp_browser'), null)
  assert.equal(readCookie('a=1', 'mp_browser'), null)
  assert.equal(readCookie(undefined, 'mp_browser'), null)
  assert.equal(readCookie('mp_browser', 'mp_browser'), null)
})

test('jetons : 64 caractères hexadécimaux, uniques, hash SHA-256 déterministe', () => {
  const t = newToken()
  assert.ok(TOKEN.test(t))
  assert.notEqual(newToken(), t)
  assert.equal(hashToken(t), hashToken(t))
  assert.notEqual(hashToken(t), t)
  assert.ok(TOKEN.test(hashToken(t)))
  assert.ok(!TOKEN.test('ABC'))
  assert.ok(!TOKEN.test(t + '0'))
})

test('cookieOptions : HttpOnly, SameSite strict, limité aux écrans', () => {
  assert.deepEqual(cookieOptions(true, 120), {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/browser/screen/',
    maxAge: 7_200_000,
  })
})
