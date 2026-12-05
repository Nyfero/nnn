import type { Request } from 'express'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import prisma from '../prisma'

// Passkeys (WebAuthn) : un appareil confirmé peut en créer une ; elle remplace ensuite
// le code par e-mail sur cet appareil, même si le navigateur a effacé ses cookies.
// Elle ne remplace pas le mot de passe, qui déverrouille la clé maître.

const CHALLENGE_TTL_MS = 5 * 60 * 1000

// Domaine et origine attendus, déduits de FRONTEND_URL (WEBAUTHN_RP_ID pour forcer le domaine)
export function relyingParty(env: NodeJS.ProcessEnv = process.env) {
  const url = new URL(env.FRONTEND_URL || 'http://localhost')
  const origins = [url.origin, ...(env.ALLOWED_ORIGINS ?? '').split(',')]
    .map((o) => o.trim())
    .filter(Boolean)
  return {
    rpName: 'Myprout',
    rpID: env.WEBAUTHN_RP_ID || url.hostname,
    origins: [...new Set(origins)],
  }
}

// Défis WebAuthn en mémoire (instance unique, comme la limitation de débit), à usage unique
export class ChallengeStore {
  private items = new Map<string, { challenge: string; expires: number }>()
  constructor(private ttlMs = CHALLENGE_TTL_MS) {}

  set(key: string, challenge: string) {
    const now = Date.now()
    if (this.items.size > 5000) {
      for (const [k, v] of this.items) if (v.expires < now) this.items.delete(k)
    }
    this.items.set(key, { challenge, expires: now + this.ttlMs })
  }

  take(key: string): string | null {
    const item = this.items.get(key)
    this.items.delete(key)
    return item && item.expires >= Date.now() ? item.challenge : null
  }
}

const challenges = new ChallengeStore()

// Réponse WebAuthn envoyée par le navigateur : forme minimale vérifiée avant la librairie
export const isWebAuthnResponse = (v: unknown): v is { id: string; response: object } =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as any).id === 'string' &&
  (v as any).id.length > 0 &&
  (v as any).id.length <= 255 &&
  !!(v as any).response &&
  typeof (v as any).response === 'object'

const splitTransports = (t: string | null) =>
  (t ? t.split(',').filter(Boolean) : undefined) as any

// ─── Création (depuis le profil, appareil courant) ───────────────────────────

export async function registrationOptions(user: { user_id: number; email: string; firstName: string; lastName: string }, sid: number) {
  const rp = relyingParty()
  const existing = await prisma.passkeys.findMany({ where: { user_id: user.user_id } })
  const options = await generateRegistrationOptions({
    rpName: rp.rpName,
    rpID: rp.rpID,
    userName: user.email,
    userDisplayName: `${user.firstName} ${user.lastName}`.trim() || user.email,
    userID: new TextEncoder().encode(`myprout:${user.user_id}`),
    attestationType: 'none',
    excludeCredentials: existing.map((p) => ({
      id: p.credential_id,
      transports: splitTransports(p.transports),
    })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
  })
  challenges.set(`reg:${sid}`, options.challenge)
  return options
}

export async function registerPasskey(
  userId: number,
  sid: number,
  deviceId: number,
  response: unknown
): Promise<{ ok: true } | { ok: false; error: string }> {
  const expectedChallenge = challenges.take(`reg:${sid}`)
  if (!expectedChallenge) return { ok: false, error: 'Demande expirée, recommencez' }
  const rp = relyingParty()
  let verification
  try {
    verification = await verifyRegistrationResponse({
      response: response as RegistrationResponseJSON,
      expectedChallenge,
      expectedOrigin: rp.origins,
      expectedRPID: rp.rpID,
      requireUserVerification: false,
    })
  } catch {
    return { ok: false, error: 'Passkey refusée' }
  }
  if (!verification.verified) return { ok: false, error: 'Passkey refusée' }

  const { credential } = verification.registrationInfo
  await prisma.passkeys.create({
    data: {
      user_id: userId,
      device_id: deviceId,
      credential_id: credential.id,
      public_key: Buffer.from(credential.publicKey),
      counter: credential.counter,
      transports: credential.transports?.join(',').slice(0, 191) ?? null,
    },
  })
  return { ok: true }
}

// ─── Connexion depuis un appareil sans cookie (demande en attente) ───────────

export async function authenticationOptions(userId: number, challengeHash: string) {
  const passkeys = await prisma.passkeys.findMany({ where: { user_id: userId } })
  if (!passkeys.length) return null
  const options = await generateAuthenticationOptions({
    rpID: relyingParty().rpID,
    allowCredentials: passkeys.map((p) => ({
      id: p.credential_id,
      transports: splitTransports(p.transports),
    })),
    userVerification: 'preferred',
  })
  challenges.set(`auth:${challengeHash}`, options.challenge)
  return options
}

// Renvoie l'appareil de la passkey si la signature est valide
export async function verifyPasskey(
  userId: number,
  challengeHash: string,
  response: { id: string }
): Promise<number | null> {
  const expectedChallenge = challenges.take(`auth:${challengeHash}`)
  if (!expectedChallenge) return null
  const passkey = await prisma.passkeys.findFirst({
    where: { credential_id: response.id, user_id: userId },
  })
  if (!passkey) return null

  const rp = relyingParty()
  let verification
  try {
    verification = await verifyAuthenticationResponse({
      response: response as AuthenticationResponseJSON,
      expectedChallenge,
      expectedOrigin: rp.origins,
      expectedRPID: rp.rpID,
      credential: {
        id: passkey.credential_id,
        publicKey: new Uint8Array(passkey.public_key),
        counter: passkey.counter,
        transports: splitTransports(passkey.transports),
      },
      requireUserVerification: false,
    })
  } catch {
    return null
  }
  if (!verification.verified) return null

  await prisma.passkeys.update({
    where: { passkey_id: passkey.passkey_id },
    data: { counter: verification.authenticationInfo.newCounter, last_used_at: new Date() },
  })
  return passkey.device_id
}
