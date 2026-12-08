'use client'
import { signIn, useSession } from "next-auth/react"
import { useEffect, useState } from "react"
import { ACCES_CHEMISAGE_LOGIN, CHEMISAGE_HOME } from "@/lib/acces-chemisage-shared"

/** Lien d'accès collègue : connexion automatique puis ouverture du Devis Chemisage. */
export default function AccesLienPage({ params }: { params: { token: string } }) {
  const [erreur, setErreur] = useState('')
  const { data: session, status } = useSession()
  /** Déjà connecté avec un autre compte (ex. le gérant) : on ne l'écrase pas. */
  const autreCompte = status === 'authenticated' && session?.user?.role !== 'chemisage'

  useEffect(() => {
    if (status === 'loading' || autreCompte) return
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
  }, [params.token, status, autreCompte])

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 max-w-sm w-full text-center space-y-2">
        <p className="text-sm font-black text-[#0e2a52]">Les Techniciens du Débouchage</p>
        {autreCompte ? (
          <>
            <p className="text-sm text-slate-700">
              Tu es déjà connecté à l&apos;application avec ton compte. Ce lien est destiné à ton collègue :
              envoie-le-lui, ou ouvre-le dans une fenêtre de navigation privée pour le tester.
            </p>
            <a href="/" className="inline-block mt-2 text-sm font-semibold text-slate-800 underline">Retour à l&apos;accueil</a>
          </>
        ) : erreur
          ? <p className="text-sm text-red-700">{erreur}</p>
          : <p className="text-sm text-slate-500">Ouverture du devis chemisage…</p>}
      </div>
    </div>
  )
}
