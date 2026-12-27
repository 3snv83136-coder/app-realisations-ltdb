import type { NextRequest } from "next/server"

/**
 * Auth des routes `/api/cron/*`.
 * - Si `CRON_SECRET` est défini : exige `Authorization: Bearer <secret>`
 *   (Vercel l’envoie automatiquement sur les Cron Jobs).
 * - Sinon : accepte l’en-tête `x-vercel-cron: 1` (toujours présent sur les
 *   invocations Cron Vercel) — sinon les SMS avis ne partent jamais en prod
 *   quand CRON_SECRET n’est pas configuré.
 * - Sinon : accepte l'agent `vercel-cron/…` des Cron Jobs Vercel.
 * - En local (hors production) : ouvert si aucun secret.
 */
export function verifyCronAuth(req: NextRequest): boolean {
  const secret = (process.env.CRON_SECRET || "").trim()
  const auth = req.headers.get("authorization") || ""
  if (secret) {
    return auth === `Bearer ${secret}`
  }
  if (req.headers.get("x-vercel-cron") === "1") {
    return true
  }
  // Les invocations Cron Vercel portent l'agent « vercel-cron/1.0 » ; l'en-tête
  // x-vercel-cron n'est pas toujours présent (SMS avis bloqués depuis le 21/12).
  if ((req.headers.get("user-agent") || "").toLowerCase().startsWith("vercel-cron/")) {
    return true
  }
  return process.env.NODE_ENV !== "production"
}
