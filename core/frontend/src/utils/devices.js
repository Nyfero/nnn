// Affichage des appareils connus (profil)

export const deviceIcon = (name = '') =>
  /iPadOS/.test(name) ? 'tablet' : /Android|iOS/.test(name) ? 'smartphone' : 'computer'

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

// « 4 décembre 2026 à 13:36 »
export const formatDateTime = (iso) => {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  return `${formatDate(d)} à ${time}`
}
