import 'dotenv/config'
import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import { coreAuth, registerModule, requireModuleSecret } from '@myprout/sdk/server'
import { loadConfig } from './config'
import { requireAdmin } from './middlewares/requireAdmin'
import adminRoutes from './routes/admin'
import sessionRoutes from './routes/session'
import { createLeaseService } from './services/leases'
import { ah, parseId } from './utils/http'
import { COOKIE_NAME, parseScreenSlot, readCookie } from './utils/lease'

const MODULE_ID = process.env.MODULE_ID ?? 'browser'
const MODULE_SECRET = process.env.MODULE_SECRET
const CORE_URL = process.env.CORE_URL ?? 'http://core-backend:3000'
const PORT = Number(process.env.PORT ?? 3000)
const REAP_MS = 30_000

if (!MODULE_SECRET) {
  console.error('MODULE_SECRET manquant')
  process.exit(1)
}

const cfg = loadConfig()
const leases = createLeaseService(cfg)

const app = express()
app.set('trust proxy', 1)
app.use(express.json({ limit: '10kb' }))

const base = `/api/${MODULE_ID}`
app.get(`${base}/health`, (_req, res) => res.json({ status: 'ok' }))

// Appelé par Caddy (forward_auth) avant chaque requête vers /browser/screen/<n>/ :
// 200 si le cookie correspond à la session en cours sur cet emplacement, 401 sinon.
// Route interne : Caddy bloque /api/*/internal/* depuis l'extérieur.
app.get(
  `${base}/internal/screen-auth`,
  ah(async (req, res) => {
    const slot = parseScreenSlot(req.get('X-Forwarded-Uri'), cfg.slots)
    const token = readCookie(req.get('Cookie'), COOKIE_NAME)
    if (slot && (await leases.checkScreen(slot, token))) return res.sendStatus(200)
    res.sendStatus(401)
  })
)

// Appelé par le core quand un compte est supprimé : ferme et efface son navigateur
app.delete(
  `${base}/internal/users/:user_id`,
  requireModuleSecret(MODULE_SECRET),
  ah(async (req, res) => {
    const userId = parseId(req.params.user_id)
    if (!userId) return res.status(400).json({ error: 'Identifiant invalide' })
    const lease = await leases.current(userId)
    if (lease) await leases.release(lease.slot, 'compte supprimé')
    res.json({ deleted: lease ? 1 : 0 })
  })
)

// Tout le reste exige un utilisateur connecté ayant accès au module (validé par le core)
app.use(base, coreAuth({ coreUrl: CORE_URL, moduleId: MODULE_ID, moduleSecret: MODULE_SECRET }))
app.use(`${base}/admin`, requireAdmin, adminRoutes(cfg, leases))
app.use(base, sessionRoutes(cfg, leases))

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err)
  res.status(500).json({ error: 'Erreur serveur' })
})

app.listen(PORT, () => {
  console.log(`[browser] http://localhost:${PORT}${base} (${cfg.slots} navigateur(s), ${cfg.maxTabs} onglet(s) max)`)

  // Libère régulièrement les sessions abandonnées : la charge reste bornée
  setInterval(() => {
    leases.reap().catch((e) => console.error('[browser] nettoyage des sessions :', e))
  }, REAP_MS).unref()

  registerModule({
    coreUrl: CORE_URL,
    id: MODULE_ID,
    secret: MODULE_SECRET,
    name: process.env.MODULE_NAME ?? 'Navigateur',
    icon: process.env.MODULE_ICON ?? 'travel_explore',
    path: process.env.MODULE_PATH ?? `/${MODULE_ID}`,
    version: process.env.npm_package_version ?? '1.0.0',
    internalUrl: process.env.MODULE_INTERNAL_URL,
  })
})
