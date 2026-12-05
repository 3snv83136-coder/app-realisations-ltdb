import type { DevisData, DevisLineData } from "@/components/DevisPDF"
import type { FactureData } from "@/components/FacturePDF"
import type { RapportToFacturePrefill } from "@/lib/rapportToFacture"

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

function nextNumeroFacture(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  const seq = String(d.getHours()).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0")
  return `FA-${y}${m}${day}-${seq}`
}

export type DevisToFactureSource = {
  devis: Partial<DevisData> & { lignes?: DevisLineData[] }
  numero?: string | null
  client_nom?: string | null
  client_email?: string | null
  client_adresse?: string | null
  client_code_postal?: string | null
  client_ville?: string | null
  client_siret?: string | null
  adresse_chantier?: string | null
  tva_taux?: number | null
}

/**
 * Payload sessionStorage `ltdb_devis_to_facture`.
 * Les désignations / lignes / objet sont recopiés à l'identique du devis.
 */
export function buildFactureFromDevis(src: DevisToFactureSource): RapportToFacturePrefill {
  const devis = src.devis || {}
  const numeroDevis = src.numero || devis.numero || ""
  const lignesSrc = Array.isArray(devis.lignes) ? devis.lignes : []

  const objet = (devis.objet || "").trim() || "Intervention"

  const lignes = lignesSrc.length
    ? lignesSrc.map((l) => ({
        designation: (l.designation || "").trim() || objet,
        description: (l.description || "").trim(),
        qte: Number.isFinite(Number(l.qte)) ? Number(l.qte) : 1,
        unite: l.unite || "forfait",
        pu_ht: Number.isFinite(Number(l.pu_ht)) ? Number(l.pu_ht) : 0,
        inclus: false,
      }))
    : [
        {
          designation: objet,
          description: "",
          qte: 1,
          unite: "forfait",
          pu_ht: 0,
          inclus: false,
        },
      ]

  const tva =
    typeof src.tva_taux === "number"
      ? src.tva_taux
      : typeof devis.tva_taux === "number"
        ? devis.tva_taux
        : 10

  const reference_dossier = numeroDevis ? `Devis ${numeroDevis}` : "Devis"

  const facture: FactureData = {
    numero: nextNumeroFacture(),
    date_facture: todayISO(),
    echeance: "À réception",
    objet,
    reference_dossier,
    lignes,
    tva_taux: tva,
    mode_reglement: "",
    observations: "",
    recommandation: "",
  }

  return {
    client_nom: src.client_nom || "",
    client_adresse: src.client_adresse || "",
    client_cp: src.client_code_postal || "",
    client_ville: src.client_ville || "",
    client_siret: (src.client_siret || "").trim() || undefined,
    adresse_chantier: src.adresse_chantier || "idem",
    reference_dossier,
    client_email: src.client_email || "",
    facture,
  }
}
