import test from 'node:test'
import assert from 'node:assert/strict'
import { checkChallenge, resendChallenge, type ChallengeDb } from '../src/services/devices'
import { deviceCodeHash } from '../src/utils/device'
import { hashToken } from '../src/utils/jwt'
import { DEVICE_CODE_MAX_ATTEMPTS, TTL } from '../src/config'

const TOKEN = 'jeton-de-test'
const GOOD = '123456'

// Base en mémoire : chaque appel rend la main (comme une vraie requête SQL),
// et updateMany avec { increment } est atomique comme en MySQL.
function fakeDb(overrides: Record<string, unknown> = {}) {
  let row: any = {
    challenge_id: 1,
    user_id: 7,
    challenge_hash: hashToken(TOKEN),
    code_hash: deviceCodeHash(TOKEN, GOOD),
    attempts: 0,
    sent_at: new Date(),
    expires_at: new Date(Date.now() + 60_000),
    user: { is_active: true },
    ...overrides,
  }
  const tick = () => new Promise((r) => setImmediate(r))
  const matches = (where: any) =>
    row &&
    row.challenge_id === where.challenge_id &&
    (where.attempts?.lt === undefined || row.attempts < where.attempts.lt) &&
    (where.sent_at === undefined || row.sent_at.getTime() === where.sent_at.getTime()) &&
    (where.code_hash === undefined || row.code_hash === where.code_hash)
  const apply = (data: any) => {
    for (const [k, v] of Object.entries<any>(data)) {
      row[k] = v && typeof v === 'object' && 'increment' in v ? row[k] + v.increment : v
    }
  }
  const delegate = {
    findUnique: async ({ where }: any) => {
      await tick()
      return row && row.challenge_hash === where.challenge_hash ? { ...row } : null
    },
    update: async ({ where, data }: any) => {
      await tick()
      if (!matches(where)) throw new Error('P2025')
      apply(data)
      return { ...row }
    },
    updateMany: async ({ where, data }: any) => {
      await tick()
      if (!matches(where)) return { count: 0 }
      apply(data)
      return { count: 1 }
    },
    delete: async ({ where }: any) => {
      await tick()
      if (!matches(where)) throw new Error('P2025')
      row = null
    },
    deleteMany: async ({ where }: any) => {
      await tick()
      if (!matches(where)) return { count: 0 }
      row = null
      return { count: 1 }
    },
  }
  return { db: { deviceChallenges: delegate } as unknown as ChallengeDb, row: () => row }
}

const req = { cookies: { deviceChallenge: TOKEN } } as any

test('checkChallenge : bon code accepté une seule fois', async () => {
  const { db } = fakeDb()
  assert.deepEqual(await checkChallenge(req, GOOD, db), { ok: true, userId: 7 })
  assert.equal((await checkChallenge(req, GOOD, db)).ok, false, 'demande consommée')
})

test('checkChallenge : la demande est annulée au 5e code erroné', async () => {
  const { db, row } = fakeDb()
  for (let i = 1; i < DEVICE_CODE_MAX_ATTEMPTS; i++) {
    const r = await checkChallenge(req, '000000', db)
    assert.equal(r.ok === false && r.code, 'DEVICE_CODE_INVALID')
  }
  const last = await checkChallenge(req, '000000', db)
  assert.equal(last.ok === false && last.status, 429)
  assert.equal(row(), null)
  assert.equal((await checkChallenge(req, GOOD, db)).ok, false, 'plus de code accepté')
})

test('checkChallenge : des essais simultanés ne dépassent pas la limite', async () => {
  const { db } = fakeDb()
  const wrong = Array.from({ length: 20 }, (_, i) => String(i).padStart(6, '0'))
  const results = await Promise.all(wrong.map((c) => checkChallenge(req, c, db)))
  // Seules les 4 premières erreurs laissent la demande ouverte ; toutes les autres l'annulent
  const stillOpen = results.filter((r) => r.ok === false && r.code === 'DEVICE_CODE_INVALID').length
  assert.ok(stillOpen < DEVICE_CODE_MAX_ATTEMPTS, `${stillOpen} erreurs sans annulation`)
  assert.equal((await checkChallenge(req, GOOD, db)).ok, false, 'demande annulée')
})

test('resendChallenge : deux renvois simultanés n\'envoient qu\'un code, et il fonctionne', async () => {
  const { db } = fakeDb({ sent_at: new Date(Date.now() - TTL.DEVICE_RESEND_MS - 1000) })
  const sent: string[] = []
  const send = async (_u: unknown, code: string) => {
    sent.push(code)
  }
  const results = await Promise.all([
    resendChallenge(req, db, send),
    resendChallenge(req, db, send),
  ])
  assert.equal(results.filter((r) => r.ok).length, 1, 'un seul renvoi accepté')
  assert.equal(sent.length, 1, 'un seul e-mail')
  assert.deepEqual(await checkChallenge(req, sent[0], db), { ok: true, userId: 7 })
})

test('resendChallenge : refusé moins d\'une minute après l\'envoi', async () => {
  const { db } = fakeDb()
  const r = await resendChallenge(req, db, async () => {})
  assert.equal(r.ok === false && r.code, 'DEVICE_RESEND_TOO_SOON')
})

test('cleanupDevices : un appareil inactif depuis un an est oublié, sauf s\'il a une session ouverte', async () => {
  const now = new Date()
  const old = new Date(now.getTime() - TTL.DEVICE_MS - 1000)
  let devices = [
    { device_id: 1, last_used_at: old, sessions: 0 }, // oublié
    { device_id: 2, last_used_at: old, sessions: 1 }, // session encore rafraîchie
    { device_id: 3, last_used_at: now, sessions: 0 }, // récent
  ]
  const db = {
    deviceChallenges: { deleteMany: async () => ({ count: 0 }) },
    devices: {
      deleteMany: async ({ where }: any) => {
        const before = devices.length
        devices = devices.filter(
          (d) =>
            !(
              d.last_used_at < where.last_used_at.lt &&
              (where.sessions?.none === undefined || d.sessions === 0)
            )
        )
        return { count: before - devices.length }
      },
    },
  } as any
  const { cleanupDevices } = await import('../src/services/devices')
  await cleanupDevices(now, db)
  assert.deepEqual(devices.map((d) => d.device_id), [2, 3])
})

test('touchDevice : un refresh prolonge le cookie de l\'appareil de la session, et seulement lui', async () => {
  const { touchDevice } = await import('../src/services/devices')
  const devices = [{ device_id: 4, token_hash: hashToken('jeton-appareil'), last_used_at: new Date(0) }]
  const db = {
    devices: {
      updateMany: async ({ where, data }: any) => {
        const d = devices.find((x) => x.device_id === where.device_id)
        if (d) Object.assign(d, data)
        return { count: d ? 1 : 0 }
      },
      findFirst: async ({ where }: any) =>
        devices.find((x) => x.device_id === where.device_id && x.token_hash === where.token_hash) ?? null,
    },
  } as any
  const run = async (cookie: string | undefined) => {
    const set: any[] = []
    const res = { cookie: (...a: any[]) => set.push(a) } as any
    await touchDevice({ cookies: cookie ? { deviceToken: cookie } : {} } as any, res, 4, db)
    return set
  }

  const renewed = await run('jeton-appareil')
  assert.equal(renewed.length, 1)
  assert.equal(renewed[0][0], 'deviceToken')
  assert.equal(renewed[0][2].maxAge, TTL.DEVICE_MS)
  assert.ok(devices[0].last_used_at.getTime() > 0, 'date mise à jour')

  assert.equal((await run('jeton-d-un-autre-appareil')).length, 0, 'cookie étranger non prolongé')
  assert.equal((await run(undefined)).length, 0)
})

test('sessions fermées au nettoyage : expirées et sans appareil (antérieures à la confirmation)', async () => {
  const { closableSessionsWhere } = await import('../src/services/sessions')
  const now = new Date()
  const where = closableSessionsWhere(now)
  // Évalue le filtre Prisma (OR de conditions simples) sur des sessions fictives
  const matches = (s: any) =>
    where.OR.some((c: any) =>
      'device_id' in c ? s.device_id === c.device_id : s.expires_at < c.expires_at.lt
    )
  const future = new Date(now.getTime() + 60_000)
  const past = new Date(now.getTime() - 60_000)
  assert.equal(matches({ device_id: 1, expires_at: future }), false, 'session normale conservée')
  assert.equal(matches({ device_id: 1, expires_at: past }), true, 'expirée')
  assert.equal(matches({ device_id: null, expires_at: future }), true, 'sans appareil')
})

test('resendChallenge : si l\'e-mail échoue, l\'ancien code reste valable et un renvoi reste possible', async () => {
  const { db } = fakeDb({ sent_at: new Date(Date.now() - TTL.DEVICE_RESEND_MS - 1000) })
  const failing = async () => {
    throw new Error('Resend : indisponible')
  }
  await assert.rejects(resendChallenge(req, db, failing), /indisponible/)
  const sent: string[] = []
  const retry = await resendChallenge(req, db, async (_u, code) => {
    sent.push(code)
  })
  assert.equal(retry.ok, true, 'renvoi possible sans attendre')
  assert.deepEqual(await checkChallenge(req, sent[0], db), { ok: true, userId: 7 })
})

test('resendChallenge : après un échec d\'envoi, le code précédent fonctionne encore', async () => {
  const { db } = fakeDb({ sent_at: new Date(Date.now() - TTL.DEVICE_RESEND_MS - 1000) })
  await assert.rejects(resendChallenge(req, db, async () => { throw new Error('échec') }))
  assert.deepEqual(await checkChallenge(req, GOOD, db), { ok: true, userId: 7 })
})
