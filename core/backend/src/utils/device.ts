import crypto from 'node:crypto'
import { hashToken } from './jwt'

// Code à 6 chiffres envoyé par e-mail pour confirmer un nouvel appareil
const DEVICE_CODE = /^\d{6}$/

export const isDeviceCode = (v: unknown): v is string =>
  typeof v === 'string' && DEVICE_CODE.test(v)

export const generateDeviceCode = (): string =>
  crypto.randomInt(0, 1_000_000).toString().padStart(6, '0')

// Le code est haché avec le jeton du cookie de la demande : une fuite de la base
// ne suffit pas à retrouver le code (10^6 essais) sans ce jeton.
export const deviceCodeHash = (challengeToken: string, code: string): string =>
  hashToken(`${challengeToken}:${code}`)

// Nom lisible de l'appareil, déduit du user-agent (ex. « Firefox sur Windows »).
// Purement informatif : il n'intervient jamais dans la reconnaissance de l'appareil.
export function deviceLabel(userAgent: unknown): string {
  if (typeof userAgent !== 'string' || !userAgent) return 'Appareil inconnu'
  const ua = userAgent.slice(0, 512)

  const browser =
    /Edg(e|A|iOS)?\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /SamsungBrowser\//.test(ua) ? 'Samsung Internet'
    : /Firefox\/|FxiOS\//.test(ua) ? 'Firefox'
    : /Chrome\/|CriOS\/|Chromium\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : null

  const os =
    /Windows/.test(ua) ? 'Windows'
    : /Android/.test(ua) ? 'Android'
    : /iPad/.test(ua) ? 'iPadOS'
    : /iPhone|iPod/.test(ua) ? 'iOS'
    : /CrOS/.test(ua) ? 'ChromeOS'
    : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
    : /Linux/.test(ua) ? 'Linux'
    : null

  if (browser && os) return `${browser} sur ${os}`
  return browser ?? os ?? 'Appareil inconnu'
}

// ─── Provenance d'une connexion ──────────────────────────────────────────────
// Purement informatif (affiché dans la liste des appareils). La localisation vient
// des en-têtes de Cloudflare (Tunnel) ; Caddy les supprime pour tout autre client,
// ils ne peuvent donc pas être forgés. Sans Cloudflare, seule l'IP est connue.

type HeaderValue = string | string[] | undefined

// Node lit les en-têtes en latin-1 : « Île-de-France » envoyé en UTF-8 doit être relu
function headerText(value: HeaderValue, max = 60): string | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string') return null
  let text = raw.trim()
  const utf8 = Buffer.from(text, 'latin1').toString('utf8')
  if (!utf8.includes('�')) text = utf8
  text = text.replace(/[\u0000-\u001f\u007f<>]/g, '').trim()
  return text ? text.slice(0, max) : null
}

let regionNames: Intl.DisplayNames | null = null
function countryName(code: string | null): string | null {
  if (!code) return null
  const c = code.toUpperCase()
  if (c === 'T1') return 'réseau Tor'
  if (!/^[A-Z]{2}$/.test(c) || c === 'XX') return null
  try {
    regionNames ??= new Intl.DisplayNames(['fr'], { type: 'region' })
    return regionNames.of(c) ?? c
  } catch {
    return c
  }
}

export function connectionLocation(headers: Record<string, HeaderValue>): string | null {
  const city = headerText(headers['cf-ipcity'])
  const region = headerText(headers['cf-region'])
  const country = countryName(headerText(headers['cf-ipcountry'], 2))
  const parts = [city, region !== city ? region : null, country].filter(Boolean)
  return parts.length ? parts.join(', ').slice(0, 150) : null
}

export function connectionIp(ip: unknown): string | null {
  if (typeof ip !== 'string' || !ip) return null
  const clean = ip.startsWith('::ffff:') ? ip.slice(7) : ip
  return /^[0-9a-fA-F:.]{2,45}$/.test(clean) ? clean : null
}
