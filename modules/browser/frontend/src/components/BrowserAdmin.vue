<template>
  <div class="admin-section">
    <h2 class="themed-h2">Sessions en cours</h2>

    <p v-if="loading" class="empty">Chargement...</p>
    <p v-else-if="sessions.length === 0" class="empty">Aucun navigateur utilisé en ce moment.</p>

    <div v-else class="rows">
      <div v-for="s in sessions" :key="s.slot" class="row">
        <div class="info">
          <span class="name">{{ userLabel(users, s.user_id) }}</span>
          <span class="meta">
            Navigateur n°{{ s.slot }} · depuis {{ time(s.started_at) }} · fin au plus tard à {{ time(s.expires_at) }}
          </span>
        </div>
        <button class="themed-button button-danger kick" @click="kick(s)">Couper</button>
      </div>
    </div>

    <p v-if="error" class="form-error">{{ error }}</p>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import api from '@/services/api'
import coreApi from '@/services/coreApi'
import { userLabel } from '@/utils/browserSession'

const sessions = ref([])
const users = ref([])
const loading = ref(true)
const error = ref('')
let timer = null

const time = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

async function load() {
  try {
    sessions.value = (await api.get('/admin/sessions')).data
    error.value = ''
  } catch (e) {
    error.value = e.response?.data?.error ?? 'Erreur lors du chargement'
  } finally {
    loading.value = false
  }
}

async function kick(s) {
  if (!confirm(`Couper la session de ${userLabel(users.value, s.user_id)} ? Ses onglets seront fermés.`)) return
  try {
    await api.delete(`/admin/sessions/${s.slot}`)
    await load()
  } catch (e) {
    error.value = e.response?.data?.error ?? 'Action impossible'
  }
}

onMounted(async () => {
  await load()
  try {
    users.value = (await coreApi.get('/admin/users')).data
  } catch {
    // noms indisponibles : les numéros d'utilisateur s'affichent à la place
  }
  timer = setInterval(load, 15_000)
})
onUnmounted(() => clearInterval(timer))
</script>

<style scoped>
.admin-section { overflow: auto; }
.empty { color: var(--mp-muted); }
.rows { display: flex; flex-direction: column; gap: 0.5rem; }
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.8rem 1rem;
  border: 1px solid var(--mp-glass-border);
  border-radius: var(--mp-radius-row);
}
.info { display: flex; flex-direction: column; gap: 0.2rem; min-width: 0; }
.name { font-weight: 500; }
.meta { color: var(--mp-muted); font-size: 0.85rem; }
.kick { width: auto; padding: 0 1rem; flex-shrink: 0; }
</style>
