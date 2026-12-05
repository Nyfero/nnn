<template>
  <BaseModal @close="$emit('close')">
    <template #header>
      <div class="modal-header-empty" />
      <div class="modal-header-title"><h2 class="themed-h2">Oublier cet appareil ?</h2></div>
      <div class="modal-header-actions">
        <button class="modal-close" type="button" aria-label="Fermer" @click="$emit('close')">
          <span class="material-icons">close</span>
        </button>
      </div>
    </template>

    <div class="modal-form">
      <div class="device-card">
        <span class="material-icons device-icon" aria-hidden="true">{{ deviceIcon(device.name) }}</span>
        <p class="device-name">
          {{ device.name }}
          <span v-if="device.current" class="badge">cet appareil</span>
          <span v-if="device.has_passkey" class="badge">passkey</span>
        </p>
      </div>

      <dl class="device-details">
        <div class="detail">
          <dt>Vu pour la dernière fois</dt>
          <dd>{{ formatDateTime(device.last_used_at) }}</dd>
        </div>
        <div class="detail">
          <dt>Ajouté le</dt>
          <dd>{{ formatDateTime(device.created_at) }}</dd>
        </div>
        <div class="detail">
          <dt>Provenance de la dernière connexion</dt>
          <dd>
            {{ device.last_location ?? 'Localisation inconnue' }}
            <span v-if="device.last_ip" class="ip">IP {{ device.last_ip }}</span>
          </dd>
        </div>
      </dl>

      <div class="forget-warning">
        <span class="material-icons warning-icon" aria-hidden="true">info</span>
        <p>
          <template v-if="device.current">
            Vous serez <strong>déconnecté</strong> de cet appareil. La prochaine connexion
            depuis ce navigateur demandera un code par e-mail.
          </template>
          <template v-else>
            Ses sessions seront <strong>fermées</strong>. La prochaine connexion depuis cet
            appareil demandera un code par e-mail.
          </template>
          <template v-if="device.has_passkey">
            Sa passkey ne sera plus acceptée (vous pourrez la supprimer aussi du
            gestionnaire de l'appareil).
          </template>
        </p>
      </div>

      <p v-if="error" class="form-error">{{ error }}</p>
    </div>

    <template #footer>
      <div class="modal-footer-left"></div>
      <div class="modal-footer-right">
        <button class="themed-button button-secondary" @click="$emit('close')">Annuler</button>
        <button class="themed-button button-danger" :disabled="loading" @click="$emit('confirm')">
          {{ loading ? 'En cours...' : "Oublier l'appareil" }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>

<script setup>
import { BaseModal } from '@myprout/ui'
import { deviceIcon, formatDateTime } from '@/utils/devices'

defineProps({
  device: { type: Object, required: true },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
})
defineEmits(['close', 'confirm'])
</script>

<style scoped>
.device-card {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}
.device-icon {
  font-size: 32px;
  color: var(--mp-accent-text);
}
.device-name {
  font-weight: 600;
  font-size: 17px;
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.device-details {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}
.detail dt {
  font-size: 12px;
  color: var(--mp-muted);
  margin: 0;
}
.detail dd {
  margin: 2px 0 0;
  font-size: 15px;
  overflow-wrap: anywhere;
}
.ip {
  display: block;
  font-family: monospace;
  font-size: 13px;
  color: var(--mp-muted);
}
.forget-warning {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 8px;
  background-color: color-mix(in srgb, var(--mp-danger) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--mp-danger) 30%, transparent);
}
.forget-warning p {
  margin: 0;
  font-size: 14px;
}
.warning-icon {
  color: var(--mp-danger);
  font-size: 24px;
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
