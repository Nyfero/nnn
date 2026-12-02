import { Router } from 'express'
import type { BrowserConfig } from '../config'
import type { LeaseService } from '../services/leases'
import { ah, parseId } from '../utils/http'
import { expiresAt } from '../utils/lease'

export default function adminRoutes(cfg: BrowserConfig, leases: LeaseService) {
  const router = Router()

  // Sessions en cours (qui utilise quel navigateur)
  router.get(
    '/sessions',
    ah(async (_req, res) => {
      const rows = await leases.list()
      res.json(
        rows.map((l) => ({
          slot: l.slot,
          user_id: l.user_id,
          started_at: l.started_at.toISOString(),
          last_seen_at: l.last_seen_at.toISOString(),
          expires_at: expiresAt(l, cfg).toISOString(),
        }))
      )
    })
  )

  // Coupe la session d'un emplacement
  router.delete(
    '/sessions/:slot',
    ah(async (req, res) => {
      const slot = parseId(req.params.slot)
      if (!slot || slot > cfg.slots) return res.status(400).json({ error: 'Emplacement invalide' })
      await leases.release(slot, `coupée par l'admin ${req.user!.user_id}`)
      res.json({ ok: true })
    })
  )

  return router
}
