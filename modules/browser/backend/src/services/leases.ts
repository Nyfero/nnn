import { timingSafeEqual } from 'node:crypto'
import { Prisma } from '@prisma/client'
import prisma from '../prisma'
import type { BrowserConfig } from '../config'
import { restartSlot } from '../docker'
import { hashToken, isExpired, newToken, pickFreeSlot, TOKEN, type Lease } from '../utils/lease'

// Emplacements en cours de nettoyage (redémarrage du conteneur) : pas attribuables en attendant
const restarting = new Set<number>()

const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'

export function createLeaseService(cfg: BrowserConfig) {
  const container = (slot: number) => `${cfg.containerPrefix}${slot}`

  // Libère un emplacement : le cookie cesse d'être valide tout de suite, puis le conteneur est remis à zéro
  async function release(slot: number, reason: string) {
    restarting.add(slot)
    try {
      const { count } = await prisma.leases.deleteMany({ where: { slot } })
      if (count) console.log(`[browser] emplacement ${slot} libéré (${reason})`)
      await restartSlot(container(slot))
    } finally {
      restarting.delete(slot)
    }
  }

  // Session en cours d'un utilisateur ; une session expirée est libérée au passage
  async function current(userId: number): Promise<Lease | null> {
    const lease = await prisma.leases.findUnique({ where: { user_id: userId } })
    if (!lease) return null
    if (isExpired(lease, cfg)) {
      await release(lease.slot, 'expirée')
      return null
    }
    return lease
  }

  return {
    current,
    release,

    async freeCount() {
      const taken = await prisma.leases.count()
      return Math.max(0, cfg.slots - taken - restarting.size)
    },

    // Attribue un navigateur (ou reprend celui de l'utilisateur) et renvoie un nouveau jeton d'accès à l'écran
    async acquire(userId: number): Promise<{ lease: Lease; token: string } | null> {
      const token = newToken()
      const token_hash = hashToken(token)

      const existing = await current(userId)
      if (existing) {
        const lease = await prisma.leases.update({
          where: { user_id: userId },
          data: { token_hash, last_seen_at: new Date() },
        })
        return { lease, token }
      }

      // Course possible entre deux utilisateurs : la clé primaire (slot) tranche, on réessaie
      for (let attempt = 0; attempt < 3; attempt++) {
        const taken = (await prisma.leases.findMany({ select: { slot: true } })).map((l) => l.slot)
        const slot = pickFreeSlot(cfg.slots, [...taken, ...restarting])
        if (slot === null) return null
        try {
          const lease = await prisma.leases.create({ data: { slot, user_id: userId, token_hash } })
          console.log(`[browser] emplacement ${slot} attribué à l'utilisateur ${userId}`)
          return { lease, token }
        } catch (e) {
          if (!isUniqueViolation(e)) throw e
          // user_id déjà présent : session ouverte en parallèle (autre onglet) -> on la reprend
          const mine = await prisma.leases.findUnique({ where: { user_id: userId } })
          if (mine) {
            const lease = await prisma.leases.update({ where: { user_id: userId }, data: { token_hash } })
            return { lease, token }
          }
        }
      }
      return null
    },

    // Signe de vie de la page du module : repousse l'arrêt pour inactivité
    async touch(userId: number): Promise<Lease | null> {
      const lease = await current(userId)
      if (!lease) return null
      return prisma.leases.update({ where: { user_id: userId }, data: { last_seen_at: new Date() } })
    },

    // Vérification de chaque requête vers l'écran (appelée par Caddy) : bon emplacement, bon jeton, session valide
    async checkScreen(slot: number, token: string | null): Promise<boolean> {
      if (!token || !TOKEN.test(token)) return false
      const lease = await prisma.leases.findUnique({ where: { slot } })
      if (!lease || isExpired(lease, cfg)) return false
      return timingSafeEqual(Buffer.from(lease.token_hash), Buffer.from(hashToken(token)))
    },

    list() {
      return prisma.leases.findMany({ orderBy: { slot: 'asc' } })
    },

    // Libère les sessions expirées (inactivité ou durée maximale atteinte)
    async reap() {
      const now = new Date()
      for (const lease of await prisma.leases.findMany()) {
        if (isExpired(lease, cfg, now)) await release(lease.slot, 'expirée')
      }
    },
  }
}

export type LeaseService = ReturnType<typeof createLeaseService>
