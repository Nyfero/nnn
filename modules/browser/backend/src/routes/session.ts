import { Router } from 'express'
import type { BrowserConfig } from '../config'
import type { LeaseService } from '../services/leases'
import { ah } from '../utils/http'
import { COOKIE_NAME, cookieOptions, leaseView, SCREEN_PATH } from '../utils/lease'

export default function sessionRoutes(cfg: BrowserConfig, leases: LeaseService) {
  const router = Router()

  const limits = { slots: cfg.slots, max_tabs: cfg.maxTabs, idle_minutes: cfg.idleMinutes, max_minutes: cfg.maxMinutes }

  // État : ma session éventuelle, places libres et limites
  router.get(
    '/session',
    ah(async (req, res) => {
      const lease = await leases.current(req.user!.user_id)
      res.json({
        session: lease ? leaseView(lease, cfg) : null,
        free: await leases.freeCount(),
        limits,
      })
    })
  )

  // Lance (ou reprend) mon navigateur : pose le cookie qui ouvre l'accès à son écran
  router.post(
    '/session',
    ah(async (req, res) => {
      const got = await leases.acquire(req.user!.user_id)
      if (!got) {
        return res.status(409).json({ error: 'Tous les navigateurs sont occupés, réessayez dans quelques minutes' })
      }
      res.cookie(COOKIE_NAME, got.token, cookieOptions(req.secure, cfg.maxMinutes))
      res.json({ session: leaseView(got.lease, cfg), free: await leases.freeCount(), limits })
    })
  )

  // Signe de vie envoyé régulièrement tant que la page est ouverte
  router.post(
    '/session/heartbeat',
    ah(async (req, res) => {
      const lease = await leases.touch(req.user!.user_id)
      if (!lease) return res.status(404).json({ error: 'Session terminée' })
      res.json({ session: leaseView(lease, cfg) })
    })
  )

  // Ferme mon navigateur : session effacée (historique, cookies, onglets)
  router.delete(
    '/session',
    ah(async (req, res) => {
      const lease = await leases.current(req.user!.user_id)
      if (lease) await leases.release(lease.slot, 'fermée par l’utilisateur')
      res.clearCookie(COOKIE_NAME, { path: SCREEN_PATH })
      res.json({ ok: true })
    })
  )

  return router
}
