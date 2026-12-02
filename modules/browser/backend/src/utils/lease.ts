import { createHash, randomBytes } from 'node:crypto'
import type { BrowserConfig } from '../config'

export const COOKIE_NAME = 'mp_browser'
export const SCREEN_PATH = '/browser/screen/'

export interface Lease {
  slot: number
  user_id: number
  started_at: Date
  last_seen_at: Date
}

// Jeton du cookie d'accès à l'écran : aléatoire, seul son hash est stocké
export const newToken = () => randomBytes(32).toString('hex')
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
export const TOKEN = /^[0-9a-f]{64}$/

// Premier emplacement libre (1..total), ou null si tout est pris
export function pickFreeSlot(total: number, taken: number[]): number | null {
  const used = new Set(taken)
  for (let slot = 1; slot <= total; slot++) if (!used.has(slot)) return slot
  return null
}

// Fin de la session : la plus proche entre inactivité et durée maximale
export function expiresAt(lease: Lease, cfg: BrowserConfig): Date {
  const idle = lease.last_seen_at.getTime() + cfg.idleMinutes * 60_000
  const max = lease.started_at.getTime() + cfg.maxMinutes * 60_000
  return new Date(Math.min(idle, max))
}

export const isExpired = (lease: Lease, cfg: BrowserConfig, now = new Date()) =>
  expiresAt(lease, cfg).getTime() <= now.getTime()

// Ce que voit l'utilisateur de sa session
export function leaseView(lease: Lease, cfg: BrowserConfig) {
  return {
    slot: lease.slot,
    url: screenUrl(lease.slot),
    started_at: lease.started_at.toISOString(),
    ends_at: new Date(lease.started_at.getTime() + cfg.maxMinutes * 60_000).toISOString(),
  }
}

export const screenUrl = (slot: number) => `${SCREEN_PATH}${slot}/`

// Emplacement visé par une URL d'écran (/browser/screen/<n>/...), borné au nombre d'emplacements
export function parseScreenSlot(uri: string | undefined, total: number): number | null {
  if (typeof uri !== 'string') return null
  const m = /^\/browser\/screen\/([1-9][0-9]?)(\/|$)/.exec(uri)
  if (!m) return null
  const slot = Number(m[1])
  return slot <= total ? slot : null
}

// Lecture d'un cookie dans l'en-tête Cookie (sans dépendance)
export function readCookie(header: string | undefined, name: string): string | null {
  if (typeof header !== 'string') return null
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i === -1) continue
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return null
}

// Cookie limité aux URL d'écran : il n'est jamais envoyé ailleurs sur le site
export function cookieOptions(secure: boolean, maxMinutes: number) {
  return {
    httpOnly: true,
    secure,
    sameSite: 'strict' as const,
    path: SCREEN_PATH,
    maxAge: maxMinutes * 60_000,
  }
}
