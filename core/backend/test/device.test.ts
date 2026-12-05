import test from 'node:test'
import assert from 'node:assert/strict'
import {
  deviceCodeHash,
  deviceLabel,
  generateDeviceCode,
  isDeviceCode,
} from '../src/utils/device'
import { DEVICE_CODE_MAX_ATTEMPTS, TTL } from '../src/config'

test('isDeviceCode : exactement 6 chiffres', () => {
  assert.ok(isDeviceCode('000123'))
  assert.ok(isDeviceCode('999999'))
  for (const bad of ['12345', '1234567', '12a456', ' 123456', '', 123456, null, undefined]) {
    assert.equal(isDeviceCode(bad), false, `refusé : ${JSON.stringify(bad)}`)
  }
})

test('generateDeviceCode : 6 chiffres, zéros initiaux conservés, valeurs variées', () => {
  const codes = new Set<string>()
  for (let i = 0; i < 500; i++) {
    const c = generateDeviceCode()
    assert.ok(isDeviceCode(c), `code invalide : ${c}`)
    codes.add(c)
  }
  assert.ok(codes.size > 450, 'les codes ne se répètent pas')
})

test('deviceCodeHash : dépend du code et du jeton de la demande', () => {
  const a = deviceCodeHash('jeton-a', '123456')
  assert.match(a, /^[0-9a-f]{64}$/)
  assert.equal(a, deviceCodeHash('jeton-a', '123456'), 'déterministe')
  assert.notEqual(a, deviceCodeHash('jeton-a', '123457'), 'autre code')
  assert.notEqual(a, deviceCodeHash('jeton-b', '123456'), 'autre navigateur : le code seul ne suffit pas')
})

const UA = {
  firefoxWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edgeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  chromeIpad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
}

test('deviceLabel : navigateur et système lisibles', () => {
  assert.equal(deviceLabel(UA.firefoxWin), 'Firefox sur Windows')
  assert.equal(deviceLabel(UA.chromeMac), 'Chrome sur macOS')
  assert.equal(deviceLabel(UA.edgeWin), 'Edge sur Windows')
  assert.equal(deviceLabel(UA.safariIphone), 'Safari sur iOS')
  assert.equal(deviceLabel(UA.chromeAndroid), 'Chrome sur Android')
  assert.equal(deviceLabel(UA.samsung), 'Samsung Internet sur Android')
  assert.equal(deviceLabel(UA.firefoxLinux), 'Firefox sur Linux')
  assert.equal(deviceLabel(UA.chromeIpad), 'Chrome sur iPadOS')
})

test('deviceLabel : user-agent absent ou inconnu', () => {
  assert.equal(deviceLabel(undefined), 'Appareil inconnu')
  assert.equal(deviceLabel(''), 'Appareil inconnu')
  assert.equal(deviceLabel(['x']), 'Appareil inconnu')
  assert.equal(deviceLabel('curl/8.5.0'), 'Appareil inconnu')
  assert.ok(deviceLabel('x'.repeat(10_000)).length <= 100, 'tient dans la colonne name')
})

test('confirmation d\'appareil : durées et limites cohérentes', () => {
  assert.equal(TTL.DEVICE_CHALLENGE_MS, 15 * 60 * 1000, 'le mail annonce 15 minutes')
  assert.ok(TTL.DEVICE_RESEND_MS < TTL.DEVICE_CHALLENGE_MS)
  assert.ok(TTL.DEVICE_MS >= 30 * 24 * 60 * 60 * 1000)
  assert.ok(DEVICE_CODE_MAX_ATTEMPTS >= 3 && DEVICE_CODE_MAX_ATTEMPTS <= 10)
})

test('connectionLocation : ville, région et pays (en-têtes Cloudflare)', async () => {
  const { connectionLocation } = await import('../src/utils/device')
  // Node lit les en-têtes en latin-1 : on simule l'UTF-8 envoyé par Cloudflare
  const latin1 = (s: string) => Buffer.from(s, 'utf8').toString('latin1')
  assert.equal(
    connectionLocation({ 'cf-ipcity': 'Paris', 'cf-region': latin1('Île-de-France'), 'cf-ipcountry': 'FR' }),
    'Paris, Île-de-France, France'
  )
  assert.equal(connectionLocation({ 'cf-ipcountry': 'DE' }), 'Allemagne')
  assert.equal(connectionLocation({ 'cf-ipcountry': 'T1' }), 'réseau Tor')
  assert.equal(connectionLocation({ 'cf-ipcountry': 'XX' }), null)
  assert.equal(connectionLocation({}), null)
  assert.equal(connectionLocation({ 'cf-ipcity': 'Monaco', 'cf-region': 'Monaco', 'cf-ipcountry': 'MC' }), 'Monaco, Monaco')
  assert.equal(connectionLocation({ 'cf-ipcity': '<script>x' }), 'scriptx', 'balises retirées')
  assert.ok(connectionLocation({ 'cf-ipcity': 'a'.repeat(500), 'cf-region': 'b'.repeat(500) })!.length <= 150)
})

test('connectionIp : IPv4, IPv6, IPv4 mappée ; le reste est ignoré', async () => {
  const { connectionIp } = await import('../src/utils/device')
  assert.equal(connectionIp('203.0.113.7'), '203.0.113.7')
  assert.equal(connectionIp('::ffff:203.0.113.7'), '203.0.113.7')
  assert.equal(connectionIp('2001:db8::1'), '2001:db8::1')
  assert.equal(connectionIp(undefined), null)
  assert.equal(connectionIp('pas une ip'), null)
})

test('passkeys : domaine et origines attendus déduits de FRONTEND_URL', async () => {
  const { relyingParty } = await import('../src/services/passkeys')
  assert.deepEqual(relyingParty({ FRONTEND_URL: 'https://myprout.fr' } as any), {
    rpName: 'Myprout',
    rpID: 'myprout.fr',
    origins: ['https://myprout.fr'],
  })
  const dev = relyingParty({
    FRONTEND_URL: 'http://localhost',
    ALLOWED_ORIGINS: 'http://localhost:5173, http://localhost',
  } as any)
  assert.equal(dev.rpID, 'localhost')
  assert.deepEqual(dev.origins, ['http://localhost', 'http://localhost:5173'])
  assert.equal(relyingParty({ FRONTEND_URL: 'https://a.myprout.fr', WEBAUTHN_RP_ID: 'myprout.fr' } as any).rpID, 'myprout.fr')
})

test('passkeys : défis à usage unique et expirés après le délai', async (t) => {
  const { ChallengeStore } = await import('../src/services/passkeys')
  let now = 1_000_000
  t.mock.method(Date, 'now', () => now)
  const store = new ChallengeStore(1000)
  store.set('a', 'défi-a')
  assert.equal(store.take('a'), 'défi-a')
  assert.equal(store.take('a'), null, 'usage unique')
  store.set('b', 'défi-b')
  now += 1001
  assert.equal(store.take('b'), null, 'expiré')
  assert.equal(store.take('inconnu'), null)
})

test('passkeys : forme de la réponse du navigateur vérifiée', async () => {
  const { isWebAuthnResponse } = await import('../src/services/passkeys')
  assert.ok(isWebAuthnResponse({ id: 'abc', response: {} }))
  for (const bad of [null, 'x', {}, { id: '' , response: {} }, { id: 'a'.repeat(256), response: {} }, { id: 'abc' }, { id: 1, response: {} }]) {
    assert.equal(isWebAuthnResponse(bad), false, JSON.stringify(bad))
  }
})
