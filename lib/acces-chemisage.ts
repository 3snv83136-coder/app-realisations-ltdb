/**
 * Accès « collègue chemisage » : un lien personnel connecte un collègue avec le
 * rôle `chemisage`, qui ne voit que l'onglet Devis Chemisage.
 *
 * Fichier compatible Edge (middleware) : Web Crypto uniquement, pas de node:crypto.
 */
import type { AuthAccount } from '@/lib/auth-users'
import { getSupabaseOrNull } from '@/lib/supabase'

import { ACCES_CHEMISAGE_LOGIN, CHEMISAGE_HOME, type AccesChemisageRow } from '@/lib/acces-chemisage-shared'

export { ACCES_CHEMISAGE_LOGIN, CHEMISAGE_HOME }
export type { AccesChemisageRow }

/** Nom de session : « acces-chemisage:<uuid> » (sert à vérifier la révocation). */
const SESSION_PREFIX = `${ACCES_CHEMISAGE_LOGIN}:`

/** Seule page ouverte au rôle chemisage. */
export function isChemisagePageAllowed(pathname: string): boolean {
  return pathname === CHEMISAGE_HOME || pathname === '/login'
}

/** API utilisées par l'onglet Devis Chemisage (les droits fins sont vérifiés dans chaque route). */
const CHEMISAGE_API_PREFIXES = [
  '/api/auth',
  '/api/devis-chemisage',
  '/api/numero/allocate',
  '/api/save-devis',
  '/api/notify-devis',
  '/api/parametres/telephone',
  '/api/proxy-image',
] as const

export function isChemisageApiAllowed(pathname: string): boolean {
  return CHEMISAGE_API_PREFIXES.some(p => pathname === p || pathname.startsWith(`${p}/`))
}


export async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
}

/** Jeton aléatoire (32 octets, base64url). */
export function newToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let bin = ''
  bytes.forEach(b => { bin += String.fromCharCode(b) })
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function estValide(row: { actif: boolean; revoked_at: string | null; expires_at: string | null }): boolean {
  if (!row.actif || row.revoked_at) return false
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return false
  return true
}

/** Vérifie un jeton de lien ; renvoie le compte de session (rôle chemisage) ou null. */
export async function verifyAccesChemisageToken(token: string | undefined): Promise<AuthAccount | null> {
  const t = (token || '').trim()
  if (t.length < 20 || t.length > 100) return null
  const sb = getSupabaseOrNull()
  if (!sb) return null
  const hash = await sha256Hex(t)
  const { data, error } = await sb
    .from('acces_chemisage')
    .select('id, label, actif, expires_at, revoked_at')
    .eq('token_hash', hash)
    .maybeSingle()
  if (error) {
    console.error('[acces-chemisage] vérification', error.message)
    return null
  }
  if (!data || !estValide(data)) return null
  const { error: upErr } = await sb.from('acces_chemisage').update({ last_used_at: new Date().toISOString() }).eq('id', data.id)
  if (upErr) console.error('[acces-chemisage] last_used_at', upErr.message)
  return {
    id: `chemisage-${data.id}`,
    login: `${SESSION_PREFIX}${data.id}`,
    role: 'chemisage',
    passwordHash: null,
    technicienId: null,
  }
}

/** La session (nom « acces-chemisage:<id> ») correspond-elle à un lien encore valide ? */
export async function isAccesChemisageSessionActive(sessionName: string): Promise<boolean> {
  if (!sessionName.startsWith(SESSION_PREFIX)) return false
  const id = sessionName.slice(SESSION_PREFIX.length)
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false
  const sb = getSupabaseOrNull()
  if (!sb) return false
  const { data, error } = await sb
    .from('acces_chemisage')
    .select('actif, expires_at, revoked_at')
    .eq('id', id)
    .maybeSingle()
  if (error || !data) return false
  return estValide(data)
}

export async function listAccesChemisage(): Promise<AccesChemisageRow[]> {
  const sb = getSupabaseOrNull()
  if (!sb) throw new Error('Supabase non configuré')
  const { data, error } = await sb
    .from('acces_chemisage')
    .select('id, label, actif, expires_at, revoked_at, last_used_at, created_at')
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw new Error(error.message)
  return (data || []) as AccesChemisageRow[]
}

/** Crée un lien ; le jeton en clair n'est renvoyé qu'une fois. */
export async function createAccesChemisage(label: string, joursValidite: number | null): Promise<{ row: AccesChemisageRow; token: string }> {
  const sb = getSupabaseOrNull()
  if (!sb) throw new Error('Supabase non configuré')
  const token = newToken()
  const expires_at = joursValidite ? new Date(Date.now() + joursValidite * 86_400_000).toISOString() : null
  const { data, error } = await sb
    .from('acces_chemisage')
    .insert({ label, token_hash: await sha256Hex(token), expires_at })
    .select('id, label, actif, expires_at, revoked_at, last_used_at, created_at')
    .single()
  if (error) throw new Error(error.message)
  return { row: data as AccesChemisageRow, token }
}

export async function revokeAccesChemisage(id: string): Promise<void> {
  const sb = getSupabaseOrNull()
  if (!sb) throw new Error('Supabase non configuré')
  const { error } = await sb.from('acces_chemisage').update({ actif: false, revoked_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
}

/**
 * Garde-fou des routes devis pour le rôle chemisage : uniquement des devis
 * variante « chemisage », sans lien à une intervention, et sans écraser un
 * document existant d'un autre type.
 */
export async function checkDevisChemisagePourPartenaire(body: { devis?: unknown; numero?: unknown }): Promise<string | null> {
  const devis = body.devis as { variant?: unknown; numero?: unknown } | undefined
  if (!devis || devis.variant !== 'chemisage') return 'Accès limité aux devis chemisage.'
  const numero = typeof body.numero === 'string' && body.numero ? body.numero : (typeof devis.numero === 'string' ? devis.numero : '')
  if (!numero) return null
  const sb = getSupabaseOrNull()
  if (!sb) return null
  const { data, error } = await sb.from('documents').select('payload').eq('type', 'devis').eq('numero', numero).maybeSingle()
  if (error) return error.message
  if (data && (data.payload as { variant?: unknown } | null)?.variant !== 'chemisage') return 'Ce numéro de devis appartient à un autre devis.'
  return null
}
