// Réglages du module, lus dans l'environnement et bornés (une valeur invalide reprend la valeur par défaut)

export interface BrowserConfig {
  slots: number // navigateurs simultanés (un conteneur Chromium par emplacement)
  maxTabs: number // onglets ouverts au maximum dans un navigateur (affiché ; appliqué par l'extension)
  idleMinutes: number // session libérée si la page du module n'a plus donné signe de vie
  maxMinutes: number // durée maximale d'une session, même active
  containerPrefix: string // conteneur de l'emplacement n : `${containerPrefix}${n}`
}

function int(value: string | undefined, def: number, min: number, max: number) {
  if (value === undefined || value.trim() === '') return def
  const n = Number(value)
  return Number.isInteger(n) && n >= min && n <= max ? n : def
}

const PREFIX = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}$/

export function loadConfig(env: Record<string, string | undefined> = process.env): BrowserConfig {
  const prefix = env.BROWSER_CONTAINER_PREFIX ?? ''
  return {
    slots: int(env.BROWSER_SLOTS, 2, 1, 20),
    maxTabs: int(env.BROWSER_MAX_TABS, 3, 1, 20),
    idleMinutes: int(env.BROWSER_IDLE_MINUTES, 3, 1, 60),
    maxMinutes: int(env.BROWSER_MAX_MINUTES, 120, 5, 24 * 60),
    containerPrefix: PREFIX.test(prefix) ? prefix : 'myprout-browser-slot-',
  }
}
