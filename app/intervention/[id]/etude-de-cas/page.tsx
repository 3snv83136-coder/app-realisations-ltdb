import Link from "next/link"
import { notFound } from "next/navigation"
import AppTabs from "@/components/AppTabs"
import EtudeDeCasEditor from "@/components/EtudeDeCasEditor"
import { getEtudeDeCas, loadEtudeDeCasContext } from "@/lib/etude-de-cas-server"
import { assertInterventionAccess, getSessionUser } from "@/lib/intervention-access"
import { getSupabaseOrNull } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export default async function EtudeDeCasPage({ params }: { params: { id: string } }) {
  const user = await getSessionUser()
  const access = await assertInterventionAccess(params.id, user)

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-white border-b border-slate-200 py-2">
        <div className="max-w-4xl mx-auto px-4"><AppTabs /></div>
      </div>
      <div className="max-w-4xl mx-auto px-4 py-6 space-y-4">
        <Link href={`/intervention/${params.id}`} className="text-sm text-blue-600 hover:underline font-semibold">
          ← Retour à la fiche
        </Link>
        {children}
      </div>
    </div>
  )

  if (!access.ok) {
    if (access.status === 404) notFound()
    return shell(<div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl">{access.error}</div>)
  }

  const sb = getSupabaseOrNull()
  if (!sb) {
    return shell(<div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl">Supabase non configuré</div>)
  }

  let ctx: Awaited<ReturnType<typeof loadEtudeDeCasContext>>
  let etude: Awaited<ReturnType<typeof getEtudeDeCas>>
  try {
    ;[ctx, etude] = await Promise.all([loadEtudeDeCasContext(sb, params.id), getEtudeDeCas(sb, params.id)])
  } catch (e) {
    return shell(
      <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl">
        Chargement impossible : {e instanceof Error ? e.message : String(e)}
      </div>,
    )
  }
  if (!ctx) notFound()

  return shell(
    <>
      <header>
        <h1 className="text-xl font-bold text-slate-900">Étude de cas</h1>
        <p className="text-sm text-slate-500">
          {(ctx.interv.type_intervention as string | null) || "Intervention"}
          {ctx.interv.reference ? ` · ${ctx.interv.reference as string}` : ""}
        </p>
      </header>
      {ctx.hasRapport ? (
        <EtudeDeCasEditor
          interventionId={params.id}
          dureeRapport={ctx.dureeRapport}
          initialEtude={etude}
        />
      ) : (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 p-4 rounded-xl text-sm">
          Le rapport n&apos;est pas encore généré : l&apos;étude de cas se construit à partir du rapport.
        </div>
      )}
    </>,
  )
}
