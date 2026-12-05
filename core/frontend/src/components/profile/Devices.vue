<template>
  <h2 class="themed-h2">Appareils connus</h2>
  <p class="devices-intro">
    Une connexion depuis un appareil absent de cette liste demande un code envoyé
    par e-mail. Une passkey (Windows Hello, Touch ID, gestionnaire de mots de passe…)
    fait reconnaître cet appareil même si le navigateur efface ses cookies. Oubliez un
    appareil perdu ou que vous n'utilisez plus : il sera déconnecté.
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
          <span v-if="d.has_passkey" class="badge badge-key" title="Reconnu par sa passkey, même sans cookie">
            <span class="material-icons" aria-hidden="true">key</span>passkey
          </span>
        </p>
        <p class="device-meta">
          Dernière connexion le {{ formatDate(d.last_used_at) }}
          <template v-if="d.last_location"> · {{ d.last_location }}</template>
        </p>
      </div>
      <button
        v-if="d.current && !d.has_passkey && passkeySupported"
        class="themed-button button-primary device-btn"
        :disabled="creatingPasskey"
        @click="createPasskey(d)"
      >
        {{ creatingPasskey ? 'Création...' : 'Créer une passkey' }}
      </button>
      <button class="themed-button button-danger device-btn" @click="openForget(d)">
        Oublier
      </button>
    </li>
  </ul>

  <p v-if="passkeyMessage" class="devices-intro">{{ passkeyMessage }}</p>
  <p v-if="passkeyError" class="form-error">{{ passkeyError }}</p>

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
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser'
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
const passkeySupported = browserSupportsWebAuthn()
const creatingPasskey = ref(false)
const passkeyMessage = ref('')
const passkeyError = ref('')

async function createPasskey(device) {
  creatingPasskey.value = true
  passkeyMessage.value = ''
  passkeyError.value = ''
  try {
    const { data: optionsJSON } = await api.post('/auth/passkeys/options')
    const response = await startRegistration({ optionsJSON })
    await api.post('/auth/passkeys', { response })
    device.has_passkey = true
    passkeyMessage.value =
      'Passkey créée : cet appareil sera reconnu même si le navigateur efface ses cookies.'
  } catch (e) {
    passkeyError.value =
      e.name === 'NotAllowedError' || e.name === 'AbortError'
        ? 'Création de la passkey annulée.'
        : e.name === 'InvalidStateError'
          ? 'Une passkey existe déjà pour ce compte sur cet appareil.'
          : (e.response?.data?.error ?? 'Impossible de créer la passkey')
  } finally {
    creatingPasskey.value = false
  }
}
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
.badge-key {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.badge-key .material-icons {
  font-size: 13px;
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
