'use client'

import Link from "next/link"
import { useEffect, useState } from "react"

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

  useEffect(() => {
    let cancelled = false
    fetch("/api/sms", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!cancelled && j) setStatus(j as SmsStatus)
      })
      .catch(() => {
        /* ignore */
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!status?.alert) return null

  const critical = status.alertLevel === "critical"
  const box = critical
    ? "bg-red-700 border-red-500 text-white"
    : "bg-amber-500 border-amber-300 text-[#1a1208]"

  return (
    <div
      role="alert"
      className={`rounded-2xl border-2 px-4 py-3 shadow-lg ${box} ${className}`}
    >
      <p className="font-black text-sm sm:text-base leading-snug">
        ⚠ Alerte SMS avis — {status.alert}
      </p>
      <p className={`mt-1 text-xs sm:text-sm font-medium ${critical ? "text-white/90" : "text-[#3d2a10]"}`}>
        {typeof status.credits === "number" ? (
          <>Crédits Brevo : <strong>{status.credits}</strong></>
        ) : (
          <>Crédits Brevo : inconnu</>
        )}
        {typeof status.overdueSms === "number" && status.overdueSms > 0 && (
          <> · En retard : <strong>{status.overdueSms}</strong></>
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
    </div>
  )
}
