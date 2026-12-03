import type { Request, Response } from 'express'
import prisma from '../prisma'
import { DEVICE_CODE_MAX_ATTEMPTS, TTL } from '../config'
import { hashToken, randomToken } from '../utils/jwt'
import { deviceCodeHash, deviceLabel, generateDeviceCode } from '../utils/device'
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
    data: { last_used_at: new Date(), name: deviceLabel(req.headers['user-agent']) },
  })
  res.cookie(DEVICE_COOKIE, token, { ...baseCookie(), maxAge: TTL.DEVICE_MS })
  return device
}

// ─── Demande de confirmation ─────────────────────────────────────────────────

type ChallengeUser = { user_id: number; firstName: string; email: string }

async function sendCode(user: ChallengeUser, code: string, req: Request) {
  await sendDeviceCodeToUser(user, code, deviceLabel(req.headers['user-agent']))
}

// Crée une demande (une seule en attente par compte), pose le cookie et envoie le code
export async function startChallenge(user: ChallengeUser, req: Request, res: Response) {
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
      },
    }),
  ])
  res.cookie(CHALLENGE_COOKIE, challenge, {
    ...baseCookie(),
    maxAge: TTL.DEVICE_CHALLENGE_MS,
  })
  await sendCode(user, code, req)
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

async function findChallenge(req: Request) {
  const token = readCookie(req, CHALLENGE_COOKIE)
  if (!token) return null
  const record = await prisma.deviceChallenges.findUnique({
    where: { challenge_hash: hashToken(token) },
    include: { user: true },
  })
  if (!record || record.expires_at < new Date()) return null
  return { token, record }
}

// Vérifie le code ; au-delà de 5 erreurs la demande est annulée
export async function checkChallenge(req: Request, code: string): Promise<ChallengeResult> {
  const found = await findChallenge(req)
  if (!found) return EXPIRED
  const { token, record } = found

  if (deviceCodeHash(token, code) !== record.code_hash) {
    const attempts = record.attempts + 1
    if (attempts >= DEVICE_CODE_MAX_ATTEMPTS) {
      await prisma.deviceChallenges.delete({ where: { challenge_id: record.challenge_id } })
      return {
        ok: false,
        status: 429,
        error: 'Trop de codes erronés, reconnectez-vous',
        code: 'DEVICE_CHALLENGE_EXPIRED',
      }
    }
    await prisma.deviceChallenges.update({
      where: { challenge_id: record.challenge_id },
      data: { attempts },
    })
    return { ok: false, status: 401, error: 'Code incorrect', code: 'DEVICE_CODE_INVALID' }
  }

  if (!record.user.is_active) {
    await prisma.deviceChallenges.delete({ where: { challenge_id: record.challenge_id } })
    return { ok: false, status: 403, error: 'Compte inactif', code: 'ACCOUNT_INACTIVE' }
  }

  await prisma.deviceChallenges.delete({ where: { challenge_id: record.challenge_id } })
  return { ok: true, userId: record.user_id }
}

// Nouveau code pour la même demande (au plus un envoi par minute)
export async function resendChallenge(req: Request): Promise<
  | { ok: true }
  | { ok: false; status: number; error: string; code: string; retryAfter?: number }
> {
  const found = await findChallenge(req)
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

  const code = generateDeviceCode()
  await prisma.deviceChallenges.update({
    where: { challenge_id: record.challenge_id },
    data: {
      code_hash: deviceCodeHash(token, code),
      attempts: 0,
      sent_at: new Date(),
      expires_at: new Date(Date.now() + TTL.DEVICE_CHALLENGE_MS),
    },
  })
  await sendCode(record.user, code, req)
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
    },
  })
  res.cookie(DEVICE_COOKIE, token, { ...baseCookie(), maxAge: TTL.DEVICE_MS })
  return device
}

export async function cleanupDevices(now: Date) {
  await prisma.deviceChallenges.deleteMany({ where: { expires_at: { lt: now } } })
  await prisma.devices.deleteMany({
    where: { last_used_at: { lt: new Date(now.getTime() - TTL.DEVICE_MS) } },
  })
}
