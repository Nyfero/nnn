// Logique pure de la page du module (testée dans test/browserSession.test.mjs)

// « 1 h 05 », « 12 min », « moins d'une minute »
export function remainingLabel(endsAt, now = Date.now()) {
  const ms = new Date(endsAt).getTime() - now
  if (!Number.isFinite(ms) || ms < 60_000) return "moins d'une minute"
  const minutes = Math.floor(ms / 60_000)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`
}

// Disponibilité affichée avant de lancer un navigateur
export function availabilityLabel(free, slots) {
  if (!slots) return ''
  if (free <= 0) return 'Tous les navigateurs sont occupés'
  if (free === 1) return `1 navigateur libre sur ${slots}`
  return `${free} navigateurs libres sur ${slots}`
}

// Rappel des limites, en une ligne
export function limitsLabel(limits) {
  if (!limits) return ''
  const tabs = limits.max_tabs === 1 ? '1 onglet' : `${limits.max_tabs} onglets`
  return `${tabs} au maximum · session fermée après ${limits.idle_minutes} min sans cette page ouverte`
}

// Nom affiché d'un utilisateur du core (admin)
export function userLabel(users, userId) {
  const u = users.find((x) => x.user_id === userId)
  if (!u) return `Utilisateur n°${userId}`
  const name = [u.firstName, u.lastName].filter(Boolean).join(' ').trim()
  return name || u.email || `Utilisateur n°${userId}`
}
