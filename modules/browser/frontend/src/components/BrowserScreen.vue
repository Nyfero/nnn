<template>
  <p v-if="loading" class="empty">Chargement...</p>

  <!-- Navigateur en cours : l'écran du Chromium distant, servi par Caddy sous /browser/screen/<n>/ -->
  <div v-else-if="session" class="screen">
    <div class="toolbar">
      <div class="info">
        <span class="dot" />
        <span>Navigateur n°{{ session.slot }}</span>
        <span class="meta">· fin dans {{ remainingLabel(session.ends_at, now) }}</span>
      </div>
      <div class="actions">
        <button class="icon-button" aria-label="Plein écran" title="Plein écran" @click="fullscreen">
          <span class="material-icons">fullscreen</span>
        </button>
        <button class="themed-button button-danger close-btn" :disabled="busy" @click="stop">
          Fermer la session
        </button>
      </div>
    </div>
    <p class="meta hint">{{ limitsLabel(limits) }}. Fermer la session efface l'historique et les cookies.</p>
    <iframe
      ref="frame"
      class="frame"
      :src="session.url"
      title="Navigateur distant"
      allow="autoplay; fullscreen; clipboard-read; clipboard-write"
      allowfullscreen
      @load="watchActivity"
    />
  </div>

  <!-- Pas de navigateur : lancement -->
  <div v-else class="launcher">
    <span class="material-icons big">travel_explore</span>
    <h2 class="themed-h2">Naviguer depuis le serveur</h2>
    <p class="lead">
      Recherches et pages s'ouvrent dans un navigateur qui tourne sur le serveur Myprout :
      les sites voient sa connexion, pas la vôtre.
    </p>
    <p v-if="ended" class="form-error">Votre session précédente s'est terminée (inactivité ou durée maximale).</p>
    <p class="meta">{{ availabilityLabel(free, limits?.slots) }}</p>
    <p class="meta">{{ limitsLabel(limits) }}</p>
    <button class="themed-button button-primary" :disabled="busy || free <= 0" @click="start">
      {{ busy ? 'Démarrage...' : 'Lancer le navigateur' }}
    </button>
    <p v-if="error" class="form-error">{{ error }}</p>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useBrowserSession } from '@/composables/useBrowserSession'
import { availabilityLabel, limitsLabel, remainingLabel } from '@/utils/browserSession'

const { session, free, limits, loading, busy, error, ended, now, start, stop } = useBrowserSession()
const frame = ref(null)

function fullscreen() {
  frame.value?.requestFullscreen?.().catch(() => {})
}

// L'activité dans l'écran (même origine) compte pour la déconnexion après inactivité de Myprout :
// sans ça, quelqu'un qui navigue 20 min dans l'iframe serait déconnecté.
let last = 0
function forward() {
  const t = Date.now()
  if (t - last < 5_000) return
  last = t
  window.dispatchEvent(new Event('keydown'))
}
function watchActivity() {
  try {
    const win = frame.value?.contentWindow
    for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) {
      win?.addEventListener(e, forward, { passive: true })
    }
  } catch {
    // écran pas encore prêt (ou refusé) : rien à suivre
  }
}
</script>

<style scoped>
.empty { color: var(--mp-muted); text-align: center; margin-top: 3rem; }

.screen { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 0.5rem; }
.toolbar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.info { display: flex; align-items: center; gap: 0.5rem; font-weight: 500; }
.actions { display: flex; align-items: center; gap: 0.5rem; }
.close-btn { width: auto; padding: 0 1rem; }
.dot { width: 10px; height: 10px; border-radius: 50%; background: var(--mp-success); flex-shrink: 0; }
.meta { color: var(--mp-muted); font-size: 0.85rem; margin: 0; }
.hint { color: var(--mp-faint); }
.frame {
  flex: 1;
  min-height: 360px;
  width: 100%;
  border: 1px solid var(--mp-glass-border);
  border-radius: var(--mp-radius-small);
  background: var(--mp-bg);
}

.launcher {
  max-width: 520px;
  margin: 3rem auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  text-align: center;
}
.launcher .themed-h2 { margin: 0; }
.launcher .themed-button { width: auto; padding: 0 1.5rem; margin-top: 0.5rem; }
.lead { color: var(--mp-muted); margin: 0; line-height: 1.5; }
.big { font-size: 48px; color: var(--mp-accent-text); }
</style>
