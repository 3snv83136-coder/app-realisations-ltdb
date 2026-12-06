'use client'
import { signIn } from "next-auth/react"
import { useEffect, useState } from "react"
import { ACCES_CHEMISAGE_LOGIN, CHEMISAGE_HOME } from "@/lib/acces-chemisage-shared"

/** Lien d'accès collègue : connexion automatique puis ouverture du Devis Chemisage. */
export default function AccesLienPage({ params }: { params: { token: string } }) {
  const [erreur, setErreur] = useState('')

  useEffect(() => {
    let annule = false
    async function connecter() {
      try {
        const res = await signIn('credentials', {
          username: ACCES_CHEMISAGE_LOGIN,
          password: params.token,
          redirect: false,
        })
        if (annule) return
        if (!res || res.error) {
          setErreur("Ce lien n'est plus valide (expiré ou révoqué). Demande un nouveau lien au gérant.")
          return
        }
        window.location.replace(CHEMISAGE_HOME)
      } catch (e) {
        console.error('[acces] connexion', e)
        if (!annule) setErreur('Connexion impossible pour le moment. Réessaie dans un instant.')
      }
    }
    void connecter()
    return () => { annule = true }
  }, [params.token])

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 max-w-sm w-full text-center space-y-2">
        <p className="text-sm font-black text-[#0e2a52]">Les Techniciens du Débouchage</p>
        {erreur
          ? <p className="text-sm text-red-700">{erreur}</p>
          : <p className="text-sm text-slate-500">Ouverture du devis chemisage…</p>}
      </div>
    </div>
  )
}
