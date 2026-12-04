<template>
  <h2 class="themed-h2">Appareils connus</h2>
  <p class="devices-intro">
    Une connexion depuis un appareil absent de cette liste demande un code envoyé
    par e-mail. Oubliez un appareil perdu ou que vous n'utilisez plus : il sera
    déconnecté.
  </p>

  <p v-if="loading" class="devices-empty">Chargement...</p>
  <p v-else-if="loadError" class="form-error">{{ loadError }}</p>
  <p v-else-if="!devices.length" class="devices-empty">
    Aucun appareil confirmé pour l'instant.
  </p>

  <ul v-else class="devices-list">
    <li v-for="d in devices" :key="d.device_id" class="device-item">
      <span class="material-icons device-icon" aria-hidden="true">{{ deviceIcon(d.name) }}</span>
      <div class="device-info">
        <p class="device-name">
          {{ d.name }}
          <span v-if="d.current" class="badge">cet appareil</span>
        </p>
        <p class="device-meta">
          Dernière connexion le {{ formatDate(d.last_used_at) }}
          <template v-if="d.last_location"> · {{ d.last_location }}</template>
        </p>
      </div>
      <button class="themed-button button-danger device-btn" @click="openForget(d)">
        Oublier
      </button>
    </li>
  </ul>

  <ForgetDeviceModal
    v-if="selected"
    :device="selected"
    :loading="removing"
    :error="actionError"
    @close="closeForget"
    @confirm="forget"
  />
</template>

<script setup>
import { onMounted, ref } from 'vue'
import api from '@/services/api'
import { useProfile } from './useProfile'
import ForgetDeviceModal from '@/components/modals/ForgetDeviceModal.vue'
import { deviceIcon, formatDate } from '@/utils/devices'

const { logout } = useProfile()
const devices = ref([])
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const selected = ref(null) // appareil affiché dans la fenêtre de confirmation
const removing = ref(false)

function openForget(device) {
  actionError.value = ''
  selected.value = device
}

function closeForget() {
  if (!removing.value) selected.value = null
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const { data } = await api.get('/auth/devices')
    devices.value = data
  } catch (e) {
    loadError.value = e.response?.data?.error ?? 'Impossible de charger les appareils'
  } finally {
    loading.value = false
  }
}

async function forget() {
  const device = selected.value
  removing.value = true
  actionError.value = ''
  try {
    await api.delete(`/auth/devices/${device.device_id}`)
    // Oublier cet appareil ferme la session en cours
    if (device.current) return await logout()
    devices.value = devices.value.filter((d) => d.device_id !== device.device_id)
    selected.value = null
  } catch (e) {
    actionError.value = e.response?.data?.error ?? 'Une erreur est survenue'
  } finally {
    removing.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.devices-intro,
.devices-empty {
  font-size: 13px;
  color: var(--mp-muted);
  margin: 0;
}
.devices-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}
.device-item {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  flex-wrap: wrap;
}
.device-icon {
  font-size: 26px;
  color: var(--mp-accent-text);
}
.device-info {
  flex: 1 1 200px;
  min-width: 0;
}
.device-name {
  font-weight: 600;
  font-size: 15px;
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.device-meta {
  font-size: 13px;
  color: var(--mp-muted);
  margin: 2px 0 0;
}
.device-btn {
  width: auto;
  flex-shrink: 0;
}
.badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--mp-accent-text);
  color: var(--mp-accent-text);
}
</style>
