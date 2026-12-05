import type { SupabaseClient } from "@supabase/supabase-js"
import { formatDjangoPublishError } from "@/lib/django-publish-error"
import {
  buildEtudeDeCas,
  buildEtudeDeCasJsonLd,
  buildSlugBase,
  dureeFromRapport,
  renderEtudeDeCasHtml,
  type EtudeDeCasContenu,
  type EtudeDeCasPhoto,
  type EtudeDeCasStatut,
  type TarifFourchette,
} from "@/lib/etude-de-cas"
import { getTelPrincipal } from "@/lib/parametres"
import { resolvePhotoCategory } from "@/lib/photo-categories"
import { findVilleByName } from "@/lib/villes-var"
import { resolvePostalCodeForPublish } from "@/lib/postal-code"
import type { RapportData, SeoData } from "@/lib/types-documents"

export type EtudeDeCasRow = {
  id: string
  intervention_id: string
  statut: EtudeDeCasStatut
  slug: string
  titre: string
  duree: string | null
  contenu: EtudeDeCasContenu
  html: string
  jsonld: Record<string, unknown>
  publiee_at: string | null
  updated_at: string
}

const ROW_COLUMNS = "id, intervention_id, statut, slug, titre, duree, contenu, html, jsonld, publiee_at, updated_at"

function normalize(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim()
}

/**
 * Tarif du type d'intervention, lu dans la table `tarifs`.
 * Correspondance exacte sur le libellé ou le type uniquement : sans tarif
 * correspondant on affiche « Sur devis » plutôt qu'une fourchette générique.
 */
export async function findTarifForType(sb: SupabaseClient, typeIntervention: string): Promise<TarifFourchette | null> {
  const needle = normalize(typeIntervention)
  if (!needle) return null
  const { data, error } = await sb
    .from("tarifs")
    .select("label, type, prix_min, prix_max, unite")
    .eq("actif", true)
  if (error) throw new Error(`Lecture des tarifs : ${error.message}`)
  const rows = (data || []) as { label: string; type: string; prix_min: number; prix_max: number; unite: string | null }[]
  const match = rows.find((r) => normalize(r.label || "") === needle || normalize(r.type || "") === needle)
  if (!match) return null
  const min = Number(match.prix_min) || 0
  if (min <= 0) return null
  return { label: match.label, min, max: Math.max(min, Number(match.prix_max) || min), unite: match.unite || "forfait" }
}

export async function getEtudeDeCas(sb: SupabaseClient, interventionId: string): Promise<EtudeDeCasRow | null> {
  const { data, error } = await sb
    .from("etudes_de_cas")
    .select(ROW_COLUMNS)
    .eq("intervention_id", interventionId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return (data as EtudeDeCasRow | null) ?? null
}

async function uniqueSlug(sb: SupabaseClient, base: string, interventionId: string): Promise<string> {
  for (let n = 1; n <= 50; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`
    const { data, error } = await sb
      .from("etudes_de_cas")
      .select("id")
      .eq("slug", candidate)
      .neq("intervention_id", interventionId)
      .limit(1)
    if (error) throw new Error(`Vérification du slug : ${error.message}`)
    if (!data || data.length === 0) return candidate
  }
  return `${base}-${interventionId.replace(/-/g, "").slice(0, 8)}`
}

/** Données de l'intervention utiles à la page /etude-de-cas (sans générer). */
export async function loadEtudeDeCasContext(sb: SupabaseClient, interventionId: string) {
  const { data: interv, error } = await sb
    .from("interventions")
    .select("id, reference, type_intervention, ville, code_postal, adresse_chantier, date_realisee, date_prevue, client_id, rapport_json, seo_json, photos_urls, photos_legendes, photos_categories")
    .eq("id", interventionId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!interv) return null
  const rapport = (interv.rapport_json || {}) as Partial<RapportData>
  const seo = (interv.seo_json || null) as SeoData | null
  return {
    interv,
    rapport,
    seo,
    hasRapport: Object.keys(rapport).length > 0,
    dureeRapport: dureeFromRapport(rapport, seo),
  }
}

/** (Re)génère l'étude de cas depuis le rapport et l'enregistre. Le statut existant est conservé. */
export async function generateEtudeDeCas(
  sb: SupabaseClient,
  interventionId: string,
  opts: { dureeSaisie: string | null },
): Promise<EtudeDeCasRow> {
  const ctx = await loadEtudeDeCasContext(sb, interventionId)
  if (!ctx) throw new Error("Intervention introuvable")
  if (!ctx.hasRapport) throw new Error("Le rapport n'est pas encore généré pour cette intervention.")
  const { interv, rapport, seo } = ctx

  let clientVille: string | null = null
  let clientCp: string | null = null
  let clientAdresse: string | null = null
  if (interv.client_id) {
    const { data: c, error: cErr } = await sb
      .from("clients")
      .select("adresse, ville, code_postal")
      .eq("id", interv.client_id)
      .maybeSingle()
    if (cErr) throw new Error(cErr.message)
    clientVille = c?.ville || null
    clientCp = c?.code_postal || null
    clientAdresse = c?.adresse || null
  }
  const ville = ((interv.ville as string | null) || clientVille || "").trim()
  if (!ville) throw new Error("Ville manquante — renseigne la ville sur l'intervention ou la fiche client.")
  const codePostal = resolvePostalCodeForPublish({
    codePostal: interv.code_postal as string | null,
    clientCp,
    adresse: (interv.adresse_chantier as string | null) || clientAdresse || "",
    ville,
    findVilleCp: (v) => findVilleByName(v)?.cp,
  })

  const urls: string[] = Array.isArray(interv.photos_urls) ? interv.photos_urls : []
  const legendes: string[] = Array.isArray(interv.photos_legendes) ? interv.photos_legendes : []
  const categories: string[] = Array.isArray(interv.photos_categories) ? interv.photos_categories : []
  const photos: EtudeDeCasPhoto[] = urls
    .map((url, i) => ({
      url,
      legende: legendes[i]?.trim() && !/^photo\s*\d+$/i.test(legendes[i].trim()) ? legendes[i].trim() : `Photo ${i + 1}`,
      categorie: resolvePhotoCategory(categories, legendes, i),
    }))
    .filter((p) => Boolean(p.url))

  const typeIntervention = (interv.type_intervention as string | null) || "Intervention"
  const date = (interv.date_realisee as string | null) || (interv.date_prevue as string | null) || new Date().toISOString().slice(0, 10)
  const dureeSaisie = opts.dureeSaisie?.trim() || null

  const source = {
    typeIntervention,
    ville,
    codePostal,
    date,
    rapport,
    seo,
    photos,
    tarif: await findTarifForType(sb, typeIntervention),
    dureeSaisie,
    telephone: await getTelPrincipal(),
  }

  const existing = await getEtudeDeCas(sb, interventionId)
  // Slug figé une fois créé : une URL publiée ne doit jamais changer.
  const slug = existing?.slug || (await uniqueSlug(sb, buildSlugBase(source), interventionId))
  const contenu = buildEtudeDeCas(source, slug)
  const html = renderEtudeDeCasHtml(contenu)
  const jsonld = buildEtudeDeCasJsonLd(contenu, { dateModified: new Date().toISOString() })

  const { data, error } = await sb
    .from("etudes_de_cas")
    .upsert(
      {
        intervention_id: interventionId,
        slug,
        titre: contenu.titre,
        duree: dureeSaisie,
        contenu,
        html,
        jsonld,
        statut: existing?.statut ?? "brouillon",
      },
      { onConflict: "intervention_id" },
    )
    .select(ROW_COLUMNS)
    .single()
  if (error) throw new Error(`Enregistrement de l'étude de cas : ${error.message}`)
  return data as EtudeDeCasRow
}

/**
 * Envoie l'étude de cas au site Django (cf. SPEC-ETUDE-DE-CAS-DJANGO.md).
 * `is_published=false` dépublie une étude déjà en ligne (retour en brouillon).
 */
export async function pushEtudeDeCasToSite(row: EtudeDeCasRow, isPublished: boolean): Promise<void> {
  const ltdbUrl = process.env.LTDB_API_URL?.replace(/\/+$/, "")
  const token = process.env.LTDB_PUBLISH_TOKEN
  if (!ltdbUrl || !token) throw new Error("Config LTDB manquante (LTDB_API_URL / LTDB_PUBLISH_TOKEN)")

  const c = row.contenu
  let res: Response
  try {
    res = await fetch(`${ltdbUrl}/api/case-studies/publish/`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        intervention_id: row.intervention_id,
        slug: row.slug,
        title: c.titre,
        service_type: c.typeIntervention,
        location: c.ville,
        postal_code: c.codePostal || "",
        intervention_date: c.date,
        summary: c.resume,
        content: row.html,
        jsonld: row.jsonld,
        is_published: isPublished,
      }),
    })
  } catch (e) {
    throw new Error(`Appel au site impossible : ${e instanceof Error ? e.message : String(e)}`)
  }
  if (!res.ok) {
    const txt = await res.text()
    let data: unknown = null
    try {
      data = JSON.parse(txt)
    } catch {
      /* réponse HTML d'erreur : on garde le texte brut */
    }
    console.error("[etude-de-cas] Django error", { status: res.status, body: txt.slice(0, 2000) })
    throw new Error(`Site : ${formatDjangoPublishError(data, txt, res.status)}`)
  }
}

export async function setEtudeDeCasStatut(
  sb: SupabaseClient,
  interventionId: string,
  statut: EtudeDeCasStatut,
): Promise<EtudeDeCasRow> {
  const row = await getEtudeDeCas(sb, interventionId)
  if (!row) throw new Error("Génère d'abord l'étude de cas.")

  // Brouillon jamais publié : rien à envoyer au site.
  if (statut === "publiee" || row.publiee_at) {
    await pushEtudeDeCasToSite(row, statut === "publiee")
  }

  const { data, error } = await sb
    .from("etudes_de_cas")
    .update({
      statut,
      ...(statut === "publiee" ? { publiee_at: row.publiee_at || new Date().toISOString() } : {}),
    })
    .eq("intervention_id", interventionId)
    .select(ROW_COLUMNS)
    .single()
  if (error) throw new Error(`Mise à jour du statut : ${error.message}`)
  return data as EtudeDeCasRow
}
