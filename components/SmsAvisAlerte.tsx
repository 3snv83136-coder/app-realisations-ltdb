'use client'

import Link from "next/link"
import { useCallback, useEffect, useState } from "react"

const CLE_RATTRAPAGE = "ltdb:rattrapage-sms-avis"
const DELAI_RATTRAPAGE_MS = 10 * 60 * 1000

type SmsStatus = {
  configured?: boolean
  credits?: number | null
  overdueSms?: number
  alert?: string | null
  alertLevel?: "critical" | "warning" | null
}

/**
 * Bandeau d’alerte SMS avis (crédits Brevo épuisés / file en retard).
 */
export default function SmsAvisAlerte({ className = "" }: { className?: string }) {
  const [status, setStatus] = useState<SmsStatus | null>(null)
  const [envoi, setEnvoi] = useState<"idle" | "en_cours" | "fait" | "erreur">("idle")
  const [envoiMsg, setEnvoiMsg] = useState<string | null>(null)

  const chargerStatut = useCallback(async (): Promise<SmsStatus | null> => {
    try {
      const r = await fetch("/api/sms", { cache: "no-store" })
      if (!r.ok) return null
      const j = (await r.json()) as SmsStatus
      setStatus(j)
      return j
    } catch (e) {
      console.error("[SmsAvisAlerte] statut SMS", e)
      return null
    }
  }, [])

  /** Envoie tout de suite les SMS avis échus (même logique que le cron). */
  const envoyerEnRetard = useCallback(async (auto: boolean) => {
    setEnvoi("en_cours")
    setEnvoiMsg(null)
    try {
      const r = await fetch("/api/relances/avis/run-sms", { method: "POST" })
      const j = (await r.json().catch(() => ({}))) as { sent?: number; errors?: string[]; error?: string }
      if (!r.ok) {
        // Technicien : envoi réservé au gérant, on n'affiche rien en mode auto
        if (auto && r.status === 403) { setEnvoi("idle"); return }
        throw new Error(j.error || `HTTP ${r.status}`)
      }
      const nb = j.sent ?? 0
      const nbErr = j.errors?.length ?? 0
      setEnvoi(nbErr > 0 ? "erreur" : "fait")
      setEnvoiMsg(
        `${nb} envoi(s) rattrapé(s)` + (nbErr > 0 ? ` · ${nbErr} en échec : ${j.errors?.slice(0, 2).join(" ; ")}` : ""),
      )
      await chargerStatut()
    } catch (e) {
      console.error("[SmsAvisAlerte] rattrapage SMS", e)
      setEnvoi("erreur")
      setEnvoiMsg(e instanceof Error ? e.message : String(e))
    }
  }, [chargerStatut])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const j = await chargerStatut()
      if (cancelled || !j?.overdueSms || j.overdueSms <= 0) return
      // Filet de sécurité si le cron horaire ne passe pas : rattrapage
      // automatique à l'ouverture, au plus une fois toutes les 10 minutes.
      try {
        const dernier = Number(window.localStorage.getItem(CLE_RATTRAPAGE) || "0")
        if (Date.now() - dernier < DELAI_RATTRAPAGE_MS) return
        window.localStorage.setItem(CLE_RATTRAPAGE, String(Date.now()))
      } catch (e) {
        console.error("[SmsAvisAlerte] localStorage", e)
      }
      if (!cancelled) await envoyerEnRetard(true)
    })()
    return () => {
      cancelled = true
    }
  }, [chargerStatut, envoyerEnRetard])

  if (!status?.alert && !envoiMsg) return null

  const critical = status?.alertLevel === "critical"
  const box = critical
    ? "bg-red-700 border-red-500 text-white"
    : "bg-amber-500 border-amber-300 text-[#1a1208]"

  return (
    <div
      role="alert"
      className={`rounded-2xl border-2 px-4 py-3 shadow-lg ${box} ${className}`}
    >
      <p className="font-black text-sm sm:text-base leading-snug">
        {status?.alert ? <>⚠ Alerte SMS avis — {status.alert}</> : <>✓ SMS avis à jour</>}
      </p>
      <p className={`mt-1 text-xs sm:text-sm font-medium ${critical ? "text-white/90" : "text-[#3d2a10]"}`}>
        {typeof status?.credits === "number" ? (
          <>Crédits Brevo : <strong>{status?.credits}</strong></>
        ) : (
          <>Crédits Brevo : inconnu</>
        )}
        {typeof status?.overdueSms === "number" && status.overdueSms > 0 && (
          <> · En retard : <strong>{status?.overdueSms}</strong></>
        )}
        {" · "}
        <Link href="/avis-google" className="underline font-bold">
          Voir avis Google
        </Link>
        {" · "}
        <Link href="/mail" className="underline font-bold">
          Mail
        </Link>
      </p>
      {typeof status?.overdueSms === "number" && status.overdueSms > 0 && (
        <button
          type="button"
          onClick={() => void envoyerEnRetard(false)}
          disabled={envoi === "en_cours"}
          className="mt-2 rounded-xl bg-white px-4 py-2 text-sm font-black text-red-700 shadow disabled:opacity-60"
        >
          {envoi === "en_cours" ? "Envoi en cours…" : "Envoyer maintenant les SMS en retard"}
        </button>
      )}
      {envoiMsg && <p className="mt-1 text-xs sm:text-sm font-bold">{envoiMsg}</p>}
    </div>
  )
}
