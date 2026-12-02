import { ref, onMounted, onUnmounted } from 'vue'
import api from '@/services/api'

const HEARTBEAT_MS = 30_000 // signe de vie tant que la page est ouverte
const POLL_MS = 10_000 // sans session : suivre les places libres

export function useBrowserSession() {
  const session = ref(null) // { slot, url, started_at, ends_at }
  const free = ref(0)
  const limits = ref(null)
  const loading = ref(true)
  const busy = ref(false)
  const error = ref('')
  const ended = ref(false) // la session s'est terminée sans action de l'utilisateur
  const now = ref(Date.now())
  let timer = null

  function apply(data) {
    if ('session' in data) session.value = data.session
    if ('free' in data) free.value = data.free
    if (data.limits) limits.value = data.limits
  }

  async function refresh() {
    try {
      apply((await api.get('/session')).data)
      error.value = ''
    } catch (e) {
      error.value = e.response?.data?.error ?? 'Impossible de joindre le module'
    } finally {
      loading.value = false
    }
  }

  async function start() {
    busy.value = true
    error.value = ''
    ended.value = false
    try {
      apply((await api.post('/session')).data)
    } catch (e) {
      error.value = e.response?.data?.error ?? 'Impossible de lancer le navigateur'
      await refresh()
    } finally {
      busy.value = false
    }
  }

  async function stop() {
    busy.value = true
    try {
      await api.delete('/session')
      session.value = null
      await refresh()
    } catch (e) {
      error.value = e.response?.data?.error ?? 'Impossible de fermer le navigateur'
    } finally {
      busy.value = false
    }
  }

  async function tick() {
    now.value = Date.now()
    if (session.value) {
      try {
        apply((await api.post('/session/heartbeat')).data)
      } catch (e) {
        // 404 : session expirée ou coupée par un admin
        if (e.response?.status === 404) {
          session.value = null
          ended.value = true
          await refresh()
        }
      }
    } else if (!document.hidden) {
      await refresh()
    }
  }

  let lastTick = 0
  onMounted(async () => {
    await refresh()
    timer = setInterval(() => {
      const period = session.value ? HEARTBEAT_MS : POLL_MS
      if (Date.now() - lastTick >= period) {
        lastTick = Date.now()
        tick()
      }
      now.value = Date.now()
    }, 5_000)
  })
  onUnmounted(() => clearInterval(timer))

  return { session, free, limits, loading, busy, error, ended, now, start, stop, refresh }
}
