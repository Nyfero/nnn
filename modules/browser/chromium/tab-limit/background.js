import { badgeText, decide, parseMaxTabs } from './limit.js'

let maxTabs = parseMaxTabs(null)
const ready = fetch(chrome.runtime.getURL('config.json'))
  .then((r) => r.json())
  .then((c) => {
    maxTabs = parseMaxTabs(c)
  })
  .catch(() => {})

async function refreshBadge() {
  const tabs = await chrome.tabs.query({})
  await chrome.action.setBadgeText({ text: badgeText(tabs.length, maxTabs) })
  await chrome.action.setTitle({ title: `Onglets : ${tabs.length} ouverts, ${maxTabs} au maximum` })
}

// Petit message affiché dans la page pour expliquer pourquoi l'onglet n'a pas été ouvert
function toast(max) {
  const el = document.createElement('div')
  el.textContent = `Limite de ${max} onglet(s) atteinte : fermez un onglet pour en ouvrir un autre.`
  el.style.cssText =
    'position:fixed;z-index:2147483647;left:50%;top:16px;transform:translateX(-50%);padding:10px 16px;' +
    'border-radius:8px;background:#1f1f1f;color:#fff;font:14px system-ui,sans-serif;box-shadow:0 4px 16px #0006'
  document.documentElement.appendChild(el)
  setTimeout(() => el.remove(), 4000)
}

async function warn(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, func: toast, args: [maxTabs] })
  } catch {
    // page interne (chrome://...) : pas d'injection possible, le badge suffit
  }
}

chrome.tabs.onCreated.addListener(async (tab) => {
  await ready
  const tabs = await chrome.tabs.query({})
  const action = decide(tab, tabs.length, maxTabs)
  if (action.close) {
    await chrome.tabs.remove(tab.id).catch(() => {})
    if (action.reopen) {
      await chrome.tabs.update(action.reopen.tabId, { url: action.reopen.url, active: true }).catch(() => {})
    } else {
      const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
      if (active?.id !== undefined) await warn(active.id)
    }
  }
  await refreshBadge()
})

chrome.tabs.onRemoved.addListener(() => refreshBadge())
chrome.runtime.onStartup.addListener(() => ready.then(refreshBadge))
chrome.runtime.onInstalled.addListener(() => ready.then(refreshBadge))
