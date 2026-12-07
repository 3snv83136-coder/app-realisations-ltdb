import { buildDonneurOrdrePdf, loadDonneurOrdre } from "@/lib/donneur-ordre"
import crypto from "crypto"
import { createElement, type ReactElement } from "react"
import { ltdbFactureEmetteur } from "@/lib/emetteur"
import { buildAdresseChantierLine } from "@/lib/facture-adresse-chantier"
import { embedImageForPdf, getLtdbSignatureDataUri } from "@/lib/pdf-image-embed"
import { pdfBufferHasText } from "@/lib/pdf-text-check"
import { getLtdbSignatureUrl } from "@/lib/rapport-signatures"
import { getSignatureClientFromRapport } from "@/lib/sync-signature-rapport"
import type { FactureData } from "@/components/FacturePDF"
import type { SupabaseClient } from "@supabase/supabase-js"

const PDFS_BUCKET = process.env.SUPABASE_PDFS_BUCKET || "intervention-pdfs"

export type GenerateTerrainPdfsInput = {
  interventionId: string
  baseUrl: string
  clientNom: string
  sb: SupabaseClient
}

export type GenerateTerrainPdfsResult = {
  rapport_url: string
  /** null pour un retour SAV (pas de facture). */
  facture_url: string | null
  rapport_bytes: number
  facture_bytes: number
  retour_sav: boolean
}

async function uploadPdf(
  sb: SupabaseClient,
  interventionId: string,
  kind: "rapport" | "facture",
  buf: Buffer,
  factureId?: string,
): Promise<string> {
  if (buf.length < 1000) {
    throw new Error(`PDF ${kind} vide ou corrompu`)
  }
  if (buf.length > 12 * 1024 * 1024) {
    throw new Error(`PDF ${kind} trop lourd (max 12 Mo)`)
  }

  const folder = interventionId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80)
  const nonce = crypto.randomBytes(3).toString("hex")
  const path = `${folder}/${kind}-${Date.now()}-${nonce}.pdf`

  const { error: upErr } = await sb.storage
    .from(PDFS_BUCKET)
    .upload(path, buf, { contentType: "application/pdf", upsert: true })

  if (upErr) throw new Error(`Upload ${kind} : ${upErr.message}`)

  const { data: pub } = sb.storage.from(PDFS_BUCKET).getPublicUrl(path)
  const url = pub?.publicUrl
  if (!url) throw new Error(`URL publique ${kind} introuvable`)

  if (kind === "rapport") {
    const { error } = await sb.from("interventions").update({ pdf_rapport_url: url }).eq("id", interventionId)
    if (error) throw new Error(error.message)
  } else {
    if (!factureId) throw new Error("Facture introuvable")
    const { error } = await sb.from("documents").update({ pdf_url: url }).eq("id", factureId)
    if (error) throw new Error(error.message)
  }

  return url
}

type RenderedTerrainPdfs = {
  rapport: Buffer
  /** null : retour SAV ou pas de facture. */
  facture: { buffer: Buffer; id: string } | null
  retourSav: boolean
}

/**
 * Aperçu : rend les PDF exactement comme à l'envoi, sans les enregistrer
 * (le PDF envoyé au client sera identique tant que rien n'est modifié).
 */
export async function renderTerrainPdfsPreview(input: GenerateTerrainPdfsInput): Promise<RenderedTerrainPdfs> {
  return renderTerrainPdfs(input)
}

export async function generateTerrainPdfsOnServer(input: GenerateTerrainPdfsInput): Promise<GenerateTerrainPdfsResult> {
  const { interventionId, sb } = input
  const r = await renderTerrainPdfs(input)
  const rapport_url = await uploadPdf(sb, interventionId, "rapport", r.rapport)
  if (!r.facture) {
    return { rapport_url, facture_url: null, rapport_bytes: r.rapport.byteLength, facture_bytes: 0, retour_sav: true }
  }
  const facture_url = await uploadPdf(sb, interventionId, "facture", r.facture.buffer, r.facture.id)
  return {
    rapport_url,
    facture_url,
    rapport_bytes: r.rapport.byteLength,
    facture_bytes: r.facture.buffer.byteLength,
    retour_sav: false,
  }
}

async function renderTerrainPdfs(input: GenerateTerrainPdfsInput): Promise<RenderedTerrainPdfs> {
  const { interventionId, baseUrl, clientNom, sb } = input

  const { data: interv, error: intErr } = await sb
    .from("interventions")
    .select("id, reference, type_intervention, adresse_chantier, ville, code_postal, date_realisee, date_prevue, agence, rapport_json, photos_urls, photos_legendes, pdf_rapport_url, technicien_id, client_id, client_final_nom, retour_sav")
    .eq("id", interventionId)
    .single()

  if (intErr || !interv) throw new Error("Intervention introuvable")
  if (!interv.rapport_json || Object.keys(interv.rapport_json as object).length === 0) {
    throw new Error("Rapport non sauvegardé")
  }

  let technicienNom = "Technicien"
  let technicienPhotoUrl: string | null = null
  if (interv.technicien_id) {
    const { data: t } = await sb.from("techniciens").select("nom, photo_url").eq("id", interv.technicien_id).maybeSingle()
    if (t?.nom) technicienNom = t.nom as string
    if (t?.photo_url) {
      technicienPhotoUrl = await embedImageForPdf(t.photo_url as string, baseUrl)
    }
  }

  let clientRow: { adresse?: string; code_postal?: string; ville?: string; siret?: string } | null = null
  if (interv.client_id) {
    const { data: cl } = await sb
      .from("clients")
      .select("adresse, code_postal, ville, siret")
      .eq("id", interv.client_id)
      .maybeSingle()
    clientRow = cl
  }

  const { data: factures } = await sb
    .from("documents")
    .select("id, payload, pdf_url")
    .eq("intervention_id", interventionId)
    .eq("type", "facture")
    .order("created_at", { ascending: false })
    .range(0, 0)

  // Retour SAV : intervention sous garantie, rapport seul (pas de facture).
  const retourSav = interv.retour_sav === true
  // Syndic / prestataire : rapport version technique + facture avec les deux adresses.
  const donneurOrdre = await loadDonneurOrdre(sb, interventionId)
  const donneurOrdrePdf = buildDonneurOrdrePdf(donneurOrdre, {
    nom: clientNom,
    adresse: clientRow?.adresse,
    code_postal: clientRow?.code_postal,
    ville: clientRow?.ville,
  })
  const facture = factures?.[0]
  if (!retourSav && !facture?.payload) throw new Error("Facture introuvable")

  const { data: accord } = await sb
    .from("accords_intervention")
    .select("signature_image, valide_at, statut")
    .eq("intervention_id", interventionId)
    .eq("statut", "VALIDE")
    .maybeSingle()

  const photoRows = await Promise.all(
    (((interv.photos_urls as string[]) || []).map(async (url, i) => {
      const embedded = await embedImageForPdf(url, baseUrl)
      if (!embedded) return null
      return {
        url: embedded,
        legende: ((interv.photos_legendes as string[]) || [])[i] || `Photo ${i + 1}`,
      }
    })),
  )
  const photos = photoRows.filter((p): p is { url: string; legende: string } => p !== null)

  const [{ renderToBuffer }, { RealisationDocument }, { FactureDocument }] = await Promise.all([
    import("@react-pdf/renderer"),
    import("@/components/RealisationPDF"),
    import("@/components/FacturePDF"),
  ])

  const sigFromRapport = getSignatureClientFromRapport(interv.rapport_json)
  const signatureLtdbUrl = getLtdbSignatureDataUri() || getLtdbSignatureUrl(baseUrl)
  const rawClientSig =
    (accord?.signature_image as string) || sigFromRapport?.image_url || null
  const signatureClientUrl = rawClientSig
    ? await embedImageForPdf(rawClientSig, baseUrl)
    : null

  const rapportBuf = await renderToBuffer(
    createElement(RealisationDocument, {
      clientNom,
      adresse: (interv.adresse_chantier as string) || "",
      ville: (interv.ville as string) || "",
      codePostal: (interv.code_postal as string) || "",
      dateIntervention: (interv.date_realisee as string) || (interv.date_prevue as string) || "",
      typeIntervention: (interv.type_intervention as string) || "",
      technicienNom,
      technicienPhotoUrl,
      rapport: interv.rapport_json,
      reference: (interv.reference as string) || undefined,
      photos,
      signatureLtdbUrl,
      signatureClientUrl,
      signatureClientDate: (accord?.valide_at as string) || sigFromRapport?.valide_at || null,
      retourSav,
      donneurOrdre: donneurOrdrePdf,
    }) as ReactElement,
  )

  const rapportBuffer = Buffer.from(rapportBuf)
  if (!pdfBufferHasText(rapportBuffer)) {
    throw new Error("PDF rapport vide (aucun texte détecté après génération)")
  }

  if (retourSav || !facture?.payload) {
    return { rapport: rapportBuffer, facture: null, retourSav: true }
  }

  const adresseLine1 = clientRow?.adresse || (interv.adresse_chantier as string) || ""
  const adresseCP = clientRow?.code_postal || (interv.code_postal as string) || ""
  const adresseVille = clientRow?.ville || (interv.ville as string) || ""
  const clientAdresseLignes: string[] = []
  if (adresseLine1) clientAdresseLignes.push(adresseLine1)
  if (adresseCP || adresseVille) {
    clientAdresseLignes.push([adresseCP, adresseVille].filter(Boolean).join(" "))
  }

  const adresseChantierComplete =
    (typeof (facture.payload as { adresse_chantier?: string })?.adresse_chantier === "string"
      && (facture.payload as { adresse_chantier?: string }).adresse_chantier?.trim())
    || buildAdresseChantierLine({
      adresse: interv.adresse_chantier as string,
      codePostal: interv.code_postal as string,
      ville: interv.ville as string,
    })
    || undefined

  const facturePayload = {
    ...(facture.payload as FactureData),
    ...(donneurOrdre ? { donneur_ordre: donneurOrdre } : {}),
    ...(adresseChantierComplete
      ? { adresse_chantier: adresseChantierComplete }
      : {}),
  } as FactureData

  const factureBuf = await renderToBuffer(
    createElement(FactureDocument, {
      emetteur: ltdbFactureEmetteur((interv.agence as string) || undefined),
      client: {
        nom: clientNom,
        nomFinal: (interv.client_final_nom as string) || undefined,
        adresseLignes: clientAdresseLignes.length > 0 ? clientAdresseLignes : ["—"],
        adresseChantier: adresseChantierComplete,
        siret: clientRow?.siret as string | undefined,
      },
      facture: facturePayload,
    }) as ReactElement,
  )

  return { rapport: rapportBuffer, facture: { buffer: Buffer.from(factureBuf), id: facture.id as string }, retourSav: false }
}

export async function terrainPdfsReady(sb: SupabaseClient, interventionId: string): Promise<{
  ready: boolean
  rapport_url: string | null
  facture_url: string | null
}> {
  const { data: interv } = await sb
    .from("interventions")
    .select("pdf_rapport_url")
    .eq("id", interventionId)
    .maybeSingle()

  const { data: factures } = await sb
    .from("documents")
    .select("pdf_url")
    .eq("intervention_id", interventionId)
    .eq("type", "facture")
    .order("created_at", { ascending: false })
    .range(0, 0)

  const rapport_url = (interv?.pdf_rapport_url as string) || null
  const facture_url = (factures?.[0]?.pdf_url as string) || null

  return {
    ready: !!(rapport_url && facture_url),
    rapport_url,
    facture_url,
  }
}
