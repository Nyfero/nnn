<template>
  <div class="themed-card login-card">
    <transition name="fade" mode="out-in">
      <div :key="step">
        <!-- LOGIN -->
        <template v-if="step === 'login'">
          <div class="login-brand">Myprout</div>
          <div class="login-header"><h2 class="themed-h2">Connexion</h2></div>
          <div class="login-body">
            <form @submit.prevent="onSubmit">
              <div class="form-group">
                <label class="themed-label" for="login-email">E-mail</label>
                <input
                  id="login-email"
                  class="themed-input"
                  v-model="form.email"
                  type="email"
                  placeholder="vous@exemple.fr"
                  autocomplete="username"
                  required
                />
              </div>
              <div class="form-group">
                <label class="themed-label" for="login-password">Mot de passe</label>
                <div class="form-wrapper">
                  <input
                    id="login-password"
                    class="themed-input"
                    v-model="form.password"
                    :type="showPassword ? 'text' : 'password'"
                    autocomplete="current-password"
                    required
                  />
                  <div class="input-actions">
                    <button
                      class="toggle-password"
                      type="button"
                      :aria-label="showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
                      @click="showPassword = !showPassword"
                    >
                      <span class="material-icons" aria-hidden="true">{{
                        showPassword ? 'visibility_off' : 'visibility'
                      }}</span>
                    </button>
                  </div>
                </div>
                <a
                  class="forgot-password"
                  href="#"
                  @click.prevent="step = 'forgot'"
                >
                  Mot de passe oublié ?
                </a>
              </div>
              <p v-if="errorMessage" class="form-error">{{ errorMessage }}</p>

              <div class="login-footer">
                <button
                  class="themed-button button-primary"
                  type="submit"
                  :disabled="!isLoginValid || isLoading"
                >
                  {{ isLoading ? 'En cours...' : 'Se connecter' }}
                </button>
                <button
                  class="text-link"
                  type="button"
                  @click="$emit('switch')"
                >
                  Créer un compte
                </button>
              </div>
            </form>
          </div>
        </template>

        <!-- NOUVEL APPAREIL : code reçu par e-mail -->
        <template v-else-if="step === 'device'">
          <div class="login-header">
            <h2 class="themed-h2">Nouvel appareil</h2>
          </div>
          <!-- Compte avec passkey : proposée d'abord, code par e-mail en secours -->
          <div v-if="!codeRequested" class="login-body">
            <p class="info-text">
              Nous ne reconnaissons pas ce navigateur. Confirmez qu'il s'agit bien de
              vous avec la passkey de cet appareil (Windows Hello, Touch ID, empreinte,
              gestionnaire de mots de passe…).
            </p>
            <p v-if="errorMessage" class="form-error">{{ errorMessage }}</p>
            <div class="login-footer">
              <button
                class="themed-button button-primary"
                type="button"
                :disabled="isLoading"
                @click="onPasskey"
              >
                <span class="material-icons" aria-hidden="true">key</span>
                {{ isLoading ? 'Vérification...' : 'Utiliser ma passkey' }}
              </button>
              <button
                class="text-link"
                type="button"
                :disabled="resendLoading"
                @click="onRequestCode"
              >
                Recevoir plutôt un code par e-mail
              </button>
              <button class="text-link" type="button" @click="backToLogin()">
                Retour
              </button>
            </div>
          </div>

          <form v-else class="login-body" @submit.prevent="onConfirmDevice">
            <p class="info-text">
              Nous ne reconnaissons pas cet appareil. Pour confirmer qu'il s'agit
              bien de vous, saisissez le code à 6 chiffres envoyé à
              <strong class="sent-email">{{ form.email }}</strong>.
            </p>
            <label class="themed-label" for="device-code">Code de confirmation</label>
            <input
              id="device-code"
              ref="codeInput"
              class="themed-input device-code"
              v-model="deviceCode"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
              placeholder="123456"
              :disabled="isLoading"
              @input="deviceCode = deviceCode.replace(/\D/g, '')"
            />
            <p class="info-text small">
              Le code expire dans 15 minutes. Pensez à vérifier vos spams.
            </p>
            <details class="device-help">
              <summary>Ce code vous est demandé à chaque connexion ?</summary>
              <p>
                Votre navigateur efface probablement ses cookies à la fermeture,
                et oublie donc que cet appareil a été confirmé. Ajoutez une exception
                pour ce site :
              </p>
              <ul>
                <li>
                  <strong>Firefox</strong> : Paramètres › Vie privée et sécurité ›
                  Cookies et données de sites › Gérer les exceptions › ajouter ce site
                  en « Autoriser ».
                </li>
                <li>
                  <strong>Chrome / Edge</strong> : Paramètres › Confidentialité ›
                  Cookies › « Sites toujours autorisés à utiliser des cookies » ›
                  ajouter ce site.
                </li>
                <li>Évitez aussi la navigation privée sur vos appareils habituels.</li>
                <li>
                  Ou, une fois connecté, créez une <strong>passkey</strong> dans
                  Profil › Appareils connus : elle remplace ce code, même si le
                  navigateur efface ses cookies.
                </li>
              </ul>
            </details>
            <p v-if="errorMessage" class="form-error">{{ errorMessage }}</p>
            <p v-if="infoMessage" class="form-info">{{ infoMessage }}</p>
            <div class="login-footer">
              <button
                class="themed-button button-primary"
                type="submit"
                :disabled="deviceCode.length !== 6 || isLoading"
              >
                {{ isLoading ? 'Vérification...' : 'Confirmer' }}
              </button>
              <button
                class="text-link"
                type="button"
                :disabled="resendLoading"
                @click="onResendCode"
              >
                Renvoyer le code
              </button>
              <button
                v-if="passkeyAvailable"
                class="text-link"
                type="button"
                @click="codeRequested = false"
              >
                Utiliser plutôt ma passkey
              </button>
              <button class="text-link" type="button" @click="backToLogin()">
                Retour
              </button>
            </div>
          </form>
        </template>

        <!-- FORGOT -->
        <template v-else-if="step === 'forgot'">
          <div class="login-header">
            <h2 class="themed-h2">Mot de passe oublié</h2>
          </div>
          <div class="login-body">
            <p class="info-text">
              Entrez votre adresse email pour recevoir un lien de
              réinitialisation.
            </p>
            <label class="themed-label" for="forgot-email">E-mail</label>
            <input
              id="forgot-email"
              class="themed-input"
              v-model="forgotEmail"
              type="email"
              placeholder="Votre email"
              :disabled="forgotLoading"
              @keyup.enter="handleForgotPassword"
            />
            <p v-if="forgotError" class="form-error">{{ forgotError }}</p>
          </div>
          <div class="login-footer">
            <button
              class="themed-button button-primary"
              @click="handleForgotPassword"
              :disabled="!forgotEmail || forgotLoading"
            >
              {{ forgotLoading ? 'Envoi...' : 'Envoyer le lien' }}
            </button>
            <button class="text-link" type="button" @click="step = 'login'">
              Retour
            </button>
          </div>
        </template>

        <!-- EMAIL SENT -->
        <template v-else-if="step === 'email-sent'">
          <div class="login-header">
            <h2 class="themed-h2">Email envoyé !</h2>
          </div>
          <div class="login-body">
            <p>
              Si un compte existe pour cette adresse, un email de
              réinitialisation va être envoyé à :
            </p>
            <a
              v-if="mailboxUrl"
              :href="mailboxUrl"
              target="_blank"
              rel="noopener"
              class="themed-button button-primary email-link-btn"
            >
              <span class="material-icons" aria-hidden="true">open_in_new</span>
              {{ forgotEmail }}
            </a>
            <strong v-else class="sent-email">{{ forgotEmail }}</strong>
            <p>Pensez à vérifier vos spams.</p>
          </div>
          <div class="login-footer">
            <button
              class="themed-button button-secondary"
              @click="step = 'login'"
            >
              Retour à la connexion
            </button>
          </div>
        </template>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { ref, computed, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/authStore'
import { navigateAfterAuth } from '@/router'
import { VaultError } from '@myprout/sdk/client'
import api from '@/services/api'

defineEmits(['switch'])

const step = ref('login') // 'login' | 'device' | 'forgot' | 'email-sent'
const showPassword = ref(false)
const errorMessage = ref('')
const isLoading = ref(false)
const forgotEmail = ref('')
const forgotError = ref('')
const forgotLoading = ref(false)
const deviceCode = ref('')
const infoMessage = ref('')
const resendLoading = ref(false)
const codeInput = ref(null)
const passkeyAvailable = ref(false) // le compte a une passkey
const codeRequested = ref(true) // code envoyé (ou demandé) par e-mail

const auth = useAuthStore()
const route = useRoute()

const form = ref({ email: '', password: '' })
const isLoginValid = computed(() => form.value.email && form.value.password)

const emailProviders = {
  'gmail.com': 'https://mail.google.com',
  'googlemail.com': 'https://mail.google.com',
  'outlook.com': 'https://outlook.live.com',
  'hotmail.com': 'https://outlook.live.com',
  'live.com': 'https://outlook.live.com',
  'yahoo.com': 'https://mail.yahoo.com',
  'yahoo.fr': 'https://mail.yahoo.com',
  'icloud.com': 'https://www.icloud.com/mail',
  'me.com': 'https://www.icloud.com/mail',
  'laposte.net': 'https://www.laposte.net/accueil',
  'orange.fr': 'https://mail.orange.fr',
  'free.fr': 'https://webmail.free.fr',
  'sfr.fr': 'https://webmail.sfr.fr',
}
const mailboxUrl = computed(
  () => emailProviders[forgotEmail.value.split('@')[1]?.toLowerCase()] ?? null
)

const loginError = (error) =>
  error instanceof VaultError
    ? 'Impossible de déverrouiller votre coffre. Contactez un administrateur.'
    : (error.response?.data?.error ?? 'Erreur de connexion au serveur')

async function onSubmit() {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const result = await auth.login(form.value.email, form.value.password)
    if (result.deviceConfirmation) {
      deviceCode.value = ''
      infoMessage.value = ''
      passkeyAvailable.value = result.passkey && !!window.PublicKeyCredential
      codeRequested.value = result.emailSent || !passkeyAvailable.value
      step.value = 'device'
      // Passkey possible mais navigateur incompatible : le code est envoyé tout de suite
      if (!result.emailSent && !passkeyAvailable.value) await auth.resendDeviceCode()
      await nextTick()
      codeInput.value?.focus()
      return
    }
    await navigateAfterAuth(route.query.redirect)
  } catch (error) {
    errorMessage.value = loginError(error)
  } finally {
    isLoading.value = false
  }
}

// La demande n'existe plus (expirée, trop d'essais) : retour à la saisie du mot de passe
function backToLogin(message = '') {
  step.value = 'login'
  form.value.password = ''
  deviceCode.value = ''
  infoMessage.value = ''
  errorMessage.value = message
}

async function onConfirmDevice() {
  isLoading.value = true
  errorMessage.value = ''
  infoMessage.value = ''
  try {
    await auth.confirmDevice(deviceCode.value, form.value.password)
    form.value.password = ''
    await navigateAfterAuth(route.query.redirect)
  } catch (error) {
    if (error.response?.data?.code === 'DEVICE_CHALLENGE_EXPIRED') {
      return backToLogin(error.response.data.error)
    }
    errorMessage.value = loginError(error)
    deviceCode.value = ''
  } finally {
    isLoading.value = false
  }
}

async function onPasskey() {
  isLoading.value = true
  errorMessage.value = ''
  try {
    await auth.confirmWithPasskey(form.value.password)
    form.value.password = ''
    await navigateAfterAuth(route.query.redirect)
  } catch (error) {
    if (error.response?.data?.code === 'DEVICE_CHALLENGE_EXPIRED') {
      return backToLogin(error.response.data.error)
    }
    // Fenêtre de la passkey fermée ou refusée par l'utilisateur
    errorMessage.value =
      error.name === 'NotAllowedError' || error.name === 'AbortError'
        ? 'Passkey annulée. Réessayez ou recevez un code par e-mail.'
        : loginError(error)
  } finally {
    isLoading.value = false
  }
}

// Passkey indisponible (autre appareil, pas de passkey ici) : envoi du code
async function onRequestCode() {
  resendLoading.value = true
  errorMessage.value = ''
  try {
    await auth.resendDeviceCode()
    codeRequested.value = true
    infoMessage.value = 'Un code vous a été envoyé par e-mail.'
    await nextTick()
    codeInput.value?.focus()
  } catch (error) {
    if (error.response?.data?.code === 'DEVICE_CHALLENGE_EXPIRED') {
      return backToLogin(error.response.data.error)
    }
    // Code déjà envoyé il y a moins d'une minute : il reste valable
    if (error.response?.data?.code === 'DEVICE_RESEND_TOO_SOON') {
      codeRequested.value = true
      return
    }
    errorMessage.value = error.response?.data?.error ?? 'Une erreur est survenue.'
  } finally {
    resendLoading.value = false
  }
}

async function onResendCode() {
  resendLoading.value = true
  errorMessage.value = ''
  infoMessage.value = ''
  try {
    await auth.resendDeviceCode()
    infoMessage.value = 'Un nouveau code a été envoyé.'
  } catch (error) {
    if (error.response?.data?.code === 'DEVICE_CHALLENGE_EXPIRED') {
      return backToLogin(error.response.data.error)
    }
    errorMessage.value = error.response?.data?.error ?? 'Une erreur est survenue.'
  } finally {
    resendLoading.value = false
  }
}

async function handleForgotPassword() {
  forgotLoading.value = true
  forgotError.value = ''
  try {
    await api.post('/auth/password/forgot', { email: forgotEmail.value })
    step.value = 'email-sent'
  } catch (error) {
    forgotError.value =
      error.response?.data?.error ?? 'Une erreur est survenue.'
  } finally {
    forgotLoading.value = false
  }
}
</script>

<style scoped>
.forgot-password {
  align-self: flex-end;
  font-size: 13px;
  font-weight: 500;
  color: var(--mp-accent-text);
  text-decoration: none;
  padding: 4px 2px;
}
.forgot-password:hover {
  text-decoration: underline;
}
.sent-email {
  color: var(--mp-text);
  overflow-wrap: anywhere;
}
.device-code {
  font-family: monospace;
  font-size: 22px;
  letter-spacing: 6px;
  text-align: center;
}
.small {
  font-size: 13px;
}
.device-help {
  font-size: 13px;
  color: var(--mp-muted);
}
.device-help summary {
  cursor: pointer;
  color: var(--mp-accent-text);
}
.device-help p,
.device-help ul {
  margin: 6px 0 0;
}
.device-help ul {
  padding-left: 18px;
}
.form-info {
  color: var(--mp-accent-text);
  font-size: 14px;
  margin: 0;
}
.email-link-btn {
  box-sizing: border-box;
  overflow-wrap: anywhere;
}
</style>
