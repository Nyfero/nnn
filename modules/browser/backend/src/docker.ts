// Redémarrage des conteneurs Chromium via le proxy filtrant (browser-docker-proxy).
// Le proxy n'autorise que POST /containers/<préfixe><n>/restart : un backend compromis ne peut rien faire d'autre.
// Le profil Chromium vit dans un tmpfs : redémarrer efface l'historique, les cookies et les onglets du précédent utilisateur.

const API = process.env.DOCKER_API_URL ?? 'http://browser-docker-proxy:2375'

export async function restartSlot(container: string): Promise<boolean> {
  try {
    const res = await fetch(`${API}/containers/${encodeURIComponent(container)}/restart?t=5`, {
      method: 'POST',
      signal: AbortSignal.timeout(60_000),
    })
    if (res.status === 204) return true
    console.error(`[browser] redémarrage de ${container} : HTTP ${res.status}`)
  } catch {
    console.error(`[browser] redémarrage de ${container} : Docker injoignable`)
  }
  return false
}
