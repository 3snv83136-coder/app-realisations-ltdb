import { auth } from "@/lib/auth"
import { getSupabaseOrNull } from "@/lib/supabase"
import type { NextRequest } from "next/server"
import { isInternalApiCall } from "@/lib/internal-auth"
import type { AuthRole } from "@/lib/auth-users"

export type SessionUser = {
  role?: AuthRole
  technicienId?: string | null
  login?: string | null
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await auth()
  if (!session?.user) return null
  return {
    role: session.user.role,
    technicienId: session.user.technicienId ?? null,
    login: session.user.name ?? null,
  }
}

/** Filtre technicien pour les listes (null = pas de filtre admin). */
export function technicienFilterForSession(user: SessionUser | null): string | null {
  if (user?.role === "tech" && user.technicienId) return user.technicienId
  return null
}

export async function assertInterventionAccess(
  interventionId: string,
  user: SessionUser | null,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!user) return { ok: false, status: 401, error: "Non authentifié" }
  if (user.role === "chemisage") return { ok: false, status: 403, error: "Accès refusé" }
  if (user.role !== "tech" || !user.technicienId) return { ok: true }

  const sb = getSupabaseOrNull()
  if (!sb) return { ok: false, status: 500, error: "Supabase non configuré" }

  const { data, error } = await sb
    .from("interventions")
    .select("technicien_id")
    .eq("id", interventionId)
    .maybeSingle()
  if (error) return { ok: false, status: 500, error: error.message }
  if (!data) return { ok: false, status: 404, error: "Intervention introuvable" }
  if (data.technicien_id !== user.technicienId) {
    return { ok: false, status: 403, error: "Accès refusé à cette intervention" }
  }
  return { ok: true }
}

/** Session utilisateur ou appel interne E2E/cron (x-internal-auth). */
export async function requireInterventionAccess(
  req: NextRequest,
  interventionId: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (isInternalApiCall(req)) return { ok: true }
  const user = await getSessionUser()
  return assertInterventionAccess(interventionId, user)
}


/**
 * Accès à un accord : admin toujours, tech seulement si l'accord est lié à
 * une de ses interventions (un accord sans intervention liée reste admin-only).
 */
export async function requireAccordAccess(
  req: NextRequest,
  accordId: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (isInternalApiCall(req)) return { ok: true }
  const user = await getSessionUser()
  if (!user) return { ok: false, status: 401, error: "Non authentifié" }
  if (user.role === "chemisage") return { ok: false, status: 403, error: "Accès refusé" }
  if (user.role !== "tech" || !user.technicienId) return { ok: true }

  const sb = getSupabaseOrNull()
  if (!sb) return { ok: false, status: 500, error: "Supabase non configuré" }

  const { data, error } = await sb
    .from("accords_intervention")
    .select("intervention_id")
    .eq("id", accordId)
    .maybeSingle()
  if (error) return { ok: false, status: 500, error: error.message }
  if (!data) return { ok: false, status: 404, error: "Accord introuvable" }
  if (!data.intervention_id) {
    return { ok: false, status: 403, error: "Accès refusé à cet accord" }
  }
  return assertInterventionAccess(data.intervention_id, user)
}
