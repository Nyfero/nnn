import type { Request, Response } from 'express'
import prisma from '../prisma'
import { DEVICE_CODE_MAX_ATTEMPTS, TTL } from '../config'
import { hashToken, randomToken } from '../utils/jwt'
import {
  connectionIp,
  connectionLocation,
  deviceCodeHash,
  deviceLabel,
  generateDeviceCode,
} from '../utils/device'
import { sendDeviceCodeToUser } from './email/email'

// Cookie longue durée qui identifie un navigateur confirmé
export const DEVICE_COOKIE = 'deviceToken'
// Cookie de courte durée qui lie la demande de confirmation au navigateur d'origine
export const CHALLENGE_COOKIE = 'deviceChallenge'
const COOKIE_PATH = '/api/core/auth'

const baseCookie = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: COOKIE_PATH,
})

// Provenance enregistrée à chaque utilisation de l'appareil
const origin = (req: Request) => ({
  last_ip: connectionIp(req.ip),
  last_location: connectionLocation(req.headers ?? {}),
})

const readCookie = (req: Request, name: string): string | null => {
  const v = req.cookies?.[name]
  return typeof v === 'string' && v.length > 0 && v.length <= 128 ? v : null
}

// ─── Appareils connus ────────────────────────────────────────────────────────

// Appareil confirmé de cet utilisateur porté par le navigateur, sinon null.
// Le cookie est reposé à chaque connexion : un appareil utilisé n'expire pas.
export async function recognizeDevice(req: Request, res: Response, userId: number) {
  const token = readCookie(req, DEVICE_COOKIE)
  if (!token) return null
  const device = await prisma.devices.findFirst({
    where: { token_hash: hashToken(token), user_id: userId },
  })
  if (!device) return null
  await prisma.devices.update({
    where: { device_id: device.device_id },
    data: {
      last_used_at: new Date(),
      name: deviceLabel(req.headers['user-agent']),
      ...origin(req),
    },
  })
  res.cookie(DEVICE_COOKIE, token, { ...baseCookie(), maxAge: TTL.DEVICE_MS })
  return device
}

// ─── Demande de confirmation ─────────────────────────────────────────────────

type ChallengeUser = { user_id: number; firstName: string; email: string }

async function sendCode(user: ChallengeUser, code: string, req: Request) {
  await sendDeviceCodeToUser(user, code, deviceLabel(req.headers['user-agent']))
}

// Crée une demande (une seule en attente par compte), pose le cookie et envoie le code.
// Avec sendEmail: false (le compte a une passkey), aucun mail n'est envoyé : la
// passkey est proposée d'abord, et le code peut être demandé tout de suite au besoin.
export async function startChallenge(
  user: ChallengeUser,
  req: Request,
  res: Response,
  { sendEmail = true } = {}
) {
  const challenge = randomToken()
  const code = generateDeviceCode()
  await prisma.$transaction([
    prisma.deviceChallenges.deleteMany({ where: { user_id: user.user_id } }),
    prisma.deviceChallenges.create({
      data: {
        user_id: user.user_id,
        challenge_hash: hashToken(challenge),
        code_hash: deviceCodeHash(challenge, code),
        expires_at: new Date(Date.now() + TTL.DEVICE_CHALLENGE_MS),
        // Aucun code envoyé : le premier envoi n'a pas à attendre une minute
        ...(!sendEmail && { sent_at: new Date(0) }),
      },
    }),
  ])
  res.cookie(CHALLENGE_COOKIE, challenge, {
    ...baseCookie(),
    maxAge: TTL.DEVICE_CHALLENGE_MS,
  })
  if (sendEmail) await sendCode(user, code, req)
}

export const clearChallengeCookie = (res: Response) =>
  res.clearCookie(CHALLENGE_COOKIE, baseCookie())

type ChallengeResult =
  | { ok: true; userId: number }
  | { ok: false; status: number; error: string; code: string }

const EXPIRED = {
  ok: false,
  status: 400,
  error: 'Demande de confirmation expirée, reconnectez-vous',
  code: 'DEVICE_CHALLENGE_EXPIRED',
} as const

// Sous-ensemble de Prisma utilisé par checkChallenge (remplaçable dans les tests)
export type ChallengeDb = Pick<typeof prisma, 'deviceChallenges'>
type CodeSender = (user: ChallengeUser, code: string, req: Request) => Promise<void>

export async function findChallenge(req: Request, db: ChallengeDb = prisma) {
  const token = readCookie(req, CHALLENGE_COOKIE)
  if (!token) return null
  const record = await db.deviceChallenges.findUnique({
    where: { challenge_hash: hashToken(token) },
    include: { user: true },
  })
  if (!record || record.expires_at < new Date()) return null
  return { token, record }
}

const TOO_MANY = {
  ok: false,
  status: 429,
  error: 'Trop de codes erronés, reconnectez-vous',
  code: 'DEVICE_CHALLENGE_EXPIRED',
} as const

// Vérifie le code ; au-delà de 5 erreurs la demande est annulée.
// Chaque essai réserve d'abord une tentative par un incrément atomique (UPDATE ...
// WHERE attempts < max) : des requêtes simultanées ne peuvent pas dépasser la limite.
export async function checkChallenge(
  req: Request,
  code: string,
  db: ChallengeDb = prisma
): Promise<ChallengeResult> {
  const found = await findChallenge(req, db)
  if (!found) return EXPIRED
  const { token, record } = found
  const where = { challenge_id: record.challenge_id }

  const reserved = await db.deviceChallenges.updateMany({
    where: { ...where, attempts: { lt: DEVICE_CODE_MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  })
  if (reserved.count === 0) {
    await db.deviceChallenges.deleteMany({ where })
    return TOO_MANY
  }

  if (deviceCodeHash(token, code) !== record.code_hash) {
    const after = await db.deviceChallenges.findUnique({
      where: { challenge_hash: record.challenge_hash },
    })
    if (!after || after.attempts >= DEVICE_CODE_MAX_ATTEMPTS) {
      await db.deviceChallenges.deleteMany({ where })
      return TOO_MANY
    }
    return { ok: false, status: 401, error: 'Code incorrect', code: 'DEVICE_CODE_INVALID' }
  }

  // Bon code : la demande est consommée (une requête concurrente ne peut pas la réutiliser)
  const { count } = await db.deviceChallenges.deleteMany({ where })
  if (count === 0) return EXPIRED
  if (!record.user.is_active) {
    return { ok: false, status: 403, error: 'Compte inactif', code: 'ACCOUNT_INACTIVE' }
  }
  return { ok: true, userId: record.user_id }
}

// Nouveau code pour la même demande (au plus un envoi par minute)
export async function resendChallenge(
  req: Request,
  db: ChallengeDb = prisma,
  send: CodeSender = sendCode
): Promise<
  | { ok: true }
  | { ok: false; status: number; error: string; code: string; retryAfter?: number }
> {
  const found = await findChallenge(req, db)
  if (!found) return EXPIRED
  const { token, record } = found

  const wait = record.sent_at.getTime() + TTL.DEVICE_RESEND_MS - Date.now()
  if (wait > 0) {
    return {
      ok: false,
      status: 429,
      error: 'Patientez avant de demander un nouveau code',
      code: 'DEVICE_RESEND_TOO_SOON',
      retryAfter: Math.ceil(wait / 1000),
    }
  }

  // Verrou optimiste sur sent_at : de deux renvois simultanés, un seul modifie la
  // demande et envoie un code ; l'autre est traité comme trop rapproché.
  const code = generateDeviceCode()
  const { count } = await db.deviceChallenges.updateMany({
    where: { challenge_id: record.challenge_id, sent_at: record.sent_at },
    data: {
      code_hash: deviceCodeHash(token, code),
      attempts: 0,
      sent_at: new Date(),
      expires_at: new Date(Date.now() + TTL.DEVICE_CHALLENGE_MS),
    },
  })
  if (count === 0) {
    return {
      ok: false,
      status: 429,
      error: 'Patientez avant de demander un nouveau code',
      code: 'DEVICE_RESEND_TOO_SOON',
      retryAfter: Math.ceil(TTL.DEVICE_RESEND_MS / 1000),
    }
  }
  try {
    await send(record.user, code, req)
  } catch (e) {
    // E-mail non parti : la demande retrouve son état (ancien code, renvoi possible)
    await db.deviceChallenges.updateMany({
      where: { challenge_id: record.challenge_id, code_hash: deviceCodeHash(token, code) },
      data: {
        code_hash: record.code_hash,
        attempts: record.attempts,
        sent_at: record.sent_at,
        expires_at: record.expires_at,
      },
    })
    throw e
  }
  return { ok: true }
}

// Enregistre le navigateur comme appareil connu et pose son cookie
export async function registerDevice(userId: number, req: Request, res: Response) {
  const token = randomToken()
  const device = await prisma.devices.create({
    data: {
      user_id: userId,
      token_hash: hashToken(token),
      name: deviceLabel(req.headers['user-agent']),
      ...origin(req),
    },
  })
  res.cookie(DEVICE_COOKIE, token, { ...baseCookie(), maxAge: TTL.DEVICE_MS })
  return device
}

// Appareil reconnu par sa passkey alors que son cookie a disparu (navigateur nettoyé) :
// nouveau jeton pour le même appareil, sans créer de doublon dans la liste.
export async function restoreDevice(deviceId: number, req: Request, res: Response) {
  const token = randomToken()
  const device = await prisma.devices.update({
    where: { device_id: deviceId },
    data: {
      token_hash: hashToken(token),
      last_used_at: new Date(),
      name: deviceLabel(req.headers['user-agent']),
      ...origin(req),
    },
  })
  res.cookie(DEVICE_COOKIE, token, { ...baseCookie(), maxAge: TTL.DEVICE_MS })
  return device
}

// Un refresh de session compte comme une utilisation de l'appareil : sa date est
// mise à jour et son cookie prolongé (s'il est bien celui de la session), pour
// qu'un navigateur resté connecté ne redevienne jamais « inconnu ».
export async function touchDevice(
  req: Request,
  res: Response,
  deviceId: number | null,
  db: Pick<typeof prisma, 'devices'> = prisma
) {
  if (!deviceId) return
  await db.devices.updateMany({
    where: { device_id: deviceId },
    data: { last_used_at: new Date(), ...origin(req) },
  })
  const token = readCookie(req, DEVICE_COOKIE)
  if (!token) return
  const own = await db.devices.findFirst({
    where: { device_id: deviceId, token_hash: hashToken(token) },
    select: { device_id: true },
  })
  if (own) res.cookie(DEVICE_COOKIE, token, { ...baseCookie(), maxAge: TTL.DEVICE_MS })
}

// Appelé après la purge des sessions expirées : un appareil qui a encore une session
// ouverte n'est jamais oublié, même sans nouvelle connexion depuis un an.
export async function cleanupDevices(
  now: Date,
  db: Pick<typeof prisma, 'deviceChallenges' | 'devices'> = prisma
) {
  await db.deviceChallenges.deleteMany({ where: { expires_at: { lt: now } } })
  await db.devices.deleteMany({
    where: {
      last_used_at: { lt: new Date(now.getTime() - TTL.DEVICE_MS) },
      sessions: { none: {} },
    },
  })
}
