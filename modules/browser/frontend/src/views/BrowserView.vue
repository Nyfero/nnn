<template>
  <div class="themed-card browser-page">
    <div v-if="session.isAdmin" class="tabs">
      <button
        v-for="t in tabs"
        :key="t.id"
        class="tab"
        :class="{ active: tab === t.id }"
        @click="tab = t.id"
      >
        {{ t.label }}
      </button>
    </div>
    <div class="body">
      <BrowserAdmin v-if="tab === 'admin' && session.isAdmin" />
      <BrowserScreen v-else />
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useSession } from '@/stores/session'
import BrowserScreen from '@/components/BrowserScreen.vue'
import BrowserAdmin from '@/components/BrowserAdmin.vue'

const session = useSession()
const tab = ref('screen')
const tabs = [
  { id: 'screen', label: 'Navigateur' },
  { id: 'admin', label: 'Sessions' },
]
</script>

<style scoped>
.browser-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.tabs { display: flex; flex-wrap: wrap; gap: 6px; padding: 16px 20px 0; }
.tab { min-height: 40px; padding: 0 16px; border-radius: 999px; border: 1px solid transparent; background: none; color: var(--mp-muted); font-size: 14px; font-weight: 500; cursor: pointer; transition: color 0.15s, background-color 0.15s; }
.tab:hover { color: var(--mp-text); }
.tab.active { background: rgba(255, 255, 255, 0.1); border-color: var(--mp-glass-border); color: var(--mp-text); }
.body { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 1rem; }
</style>
