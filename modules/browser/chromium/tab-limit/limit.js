// Logique pure de la limite d'onglets (testée par modules/browser/frontend/test/tabLimit.test.mjs)

export const DEFAULT_MAX_TABS = 3

// Valeur lue dans config.json (écrit au démarrage du conteneur à partir de MAX_TABS)
export function parseMaxTabs(config) {
  const n = config?.maxTabs
  return Number.isInteger(n) && n >= 1 && n <= 20 ? n : DEFAULT_MAX_TABS
}

// Que faire d'un onglet qui vient d'être créé, sachant le nombre total d'onglets ouverts (lui compris) ?
// Au-delà de la limite il est fermé ; si c'était un lien ouvert depuis un autre onglet,
// la page s'ouvre à la place dans cet onglet pour ne pas être perdue.
export function decide(tab, openTabs, maxTabs) {
  if (openTabs <= maxTabs) return { close: false }
  const url = tab.pendingUrl || tab.url || ''
  const reopen = /^https?:\/\//i.test(url) && Number.isInteger(tab.openerTabId) ? { tabId: tab.openerTabId, url } : null
  return { close: true, reopen }
}

export const badgeText = (openTabs, maxTabs) => `${Math.min(openTabs, maxTabs)}/${maxTabs}`
