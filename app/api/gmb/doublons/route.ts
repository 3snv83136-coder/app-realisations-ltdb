import { NextRequest, NextResponse } from "next/server"
import { deleteGmbPost, listGmbPosts } from "@/lib/gmb"
import { trouverDoublonsGmb, type GmbDoublonGroupe, type GmbInterventionLink } from "@/lib/gmb-doublons"
import { requireAdminApi } from "@/lib/rh/require-admin"
import { getSupabaseOrNull } from "@/lib/supabase"
import { errorMessage } from "@/lib/error-message"
import type { SeoData } from "@/lib/types-documents"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const SITE = "https://lestechniciensdudebouchage.fr"

async function chargerLiens(): Promise<GmbInterventionLink[]> {
  const sb = getSupabaseOrNull()
  if (!sb) return []
  const { data, error } = await sb
    .from("interventions")
    .select("seo_json, publie_slug")
  if (error) throw new Error(`Lecture interventions : ${error.message}`)
  return (data || []).map(row => {
    const seo = (row.seo_json || {}) as SeoData
    return {
      gmbPostName: seo.gmb_post_name || null,
      explicationUrl: seo.explication_url || null,
      realisationUrl: row.publie_slug ? `${SITE}/nos-realisations/${row.publie_slug}` : null,
    }
  })
}

async function detecter(): Promise<GmbDoublonGroupe[]> {
  const [posts, liens] = await Promise.all([listGmbPosts(), chargerLiens()])
  return trouverDoublonsGmb(posts, liens)
}

/** GET — aperçu des doublons (rien n'est supprimé). */
export async function GET() {
  const auth = await requireAdminApi()
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  try {
    const groupes = await detecter()
    return NextResponse.json({ ok: true, groupes })
  } catch (e) {
    return NextResponse.json({ error: errorMessage(e), groupes: [] }, { status: 500 })
  }
}

/**
 * POST { names } — supprime les posts choisis, seulement s'ils sont encore
 * détectés comme doublons à supprimer (jamais le post gardé).
 */
export async function POST(req: NextRequest) {
  const auth = await requireAdminApi()
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  let body: { names?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 })
  }
  const demandes = Array.isArray(body.names)
    ? body.names.filter((n): n is string => typeof n === "string" && n.length > 0)
    : []
  if (demandes.length === 0) {
    return NextResponse.json({ error: "Aucun post à supprimer" }, { status: 400 })
  }

  try {
    const groupes = await detecter()
    const autorises = new Set(groupes.flatMap(g => g.supprimer.map(p => p.name)))
    const supprimes: string[] = []
    const erreurs: string[] = []
    for (const name of demandes) {
      if (!autorises.has(name)) {
        erreurs.push(`${name} : n'est plus un doublon, ignoré`)
        continue
      }
      try {
        await deleteGmbPost(name)
        supprimes.push(name)
      } catch (e) {
        erreurs.push(`${name} : ${errorMessage(e)}`)
      }
    }
    return NextResponse.json({ ok: true, supprimes, erreurs })
  } catch (e) {
    return NextResponse.json({ error: errorMessage(e) }, { status: 500 })
  }
}
