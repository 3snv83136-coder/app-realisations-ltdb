import { auth } from '@/lib/auth'
import { chargerAccueilStats, type AccueilStats } from '@/lib/accueil-stats'
import { AccueilVue } from '@/components/accueil/AccueilVue'

export const dynamic = 'force-dynamic'

export default async function Home() {

  const session = await auth()
  const isDemo = session?.user?.isDemo === true
  const prenom = !isDemo && session?.user?.name ? session.user.name : null

  let stats: AccueilStats | null = null
  let erreur: string | null = null
  try {
    stats = await chargerAccueilStats()
  } catch (e) {
    console.error('[accueil] chiffres indisponibles', e)
    erreur = 'Chiffres momentanément indisponibles.'
  }

  return <AccueilVue stats={stats} erreur={erreur} prenom={prenom} isDemo={isDemo} />
}
