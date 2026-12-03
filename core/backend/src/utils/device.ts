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
