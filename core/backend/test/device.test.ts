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
