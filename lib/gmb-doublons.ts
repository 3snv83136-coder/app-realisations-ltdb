import type { GmbPost } from "@/lib/gmb"

/** Lien connu entre une intervention et ses posts Google (lu en base). */
export type GmbInterventionLink = {
  /** Post enregistré lors de la dernière publication. */
  gmbPostName: string | null
  /** Page d'explication : cible actuelle du bouton « En savoir plus ». */
  explicationUrl: string | null
  /** Page réalisation : cible du bouton des anciens posts. */
  realisationUrl: string | null
}

export type GmbDoublonGroupe = {
  garder: GmbPost
  supprimer: GmbPost[]
}

function normUrl(url: string | null | undefined): string {
  if (!url) return ""
  try {
    const u = new URL(url)
    const path = u.pathname.replace(/\/+$/, "")
    // La page d'accueil sert de lien par défaut : elle ne désigne aucune intervention.
    if (!path) return ""
    return `${u.hostname.replace(/^www\./, "")}${path}`.toLowerCase()
  } catch {
    return ""
  }
}

function normText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

export function mentionneEnSavoirPlus(post: Pick<GmbPost, "summary">): boolean {
  return normText(post.summary).includes("en savoir plus")
}

function score(post: GmbPost, postsConnus: Set<string>): number {
  let s = 0
  if (mentionneEnSavoirPlus(post)) s += 8
  if (postsConnus.has(post.name)) s += 4
  if (post.ctaType === "LEARN_MORE" && post.ctaUrl) s += 2
  if (post.state === "LIVE") s += 1
  return s
}

/**
 * Regroupe les posts qui parlent de la même intervention : même lien
 * « En savoir plus », même photo, même texte, ou ancien + nouveau lien d'une
 * même intervention. Dans chaque groupe, garde le post dont le texte invite à
 * cliquer « En savoir plus » (le plus ancien en cas d'égalité).
 */
export function trouverDoublonsGmb(
  posts: GmbPost[],
  links: GmbInterventionLink[],
): GmbDoublonGroupe[] {
  const parent = posts.map((_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const union = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[rb] = ra
  }

  const parCle = new Map<string, number>()
  const lier = (cle: string, i: number) => {
    if (!cle) return
    const j = parCle.get(cle)
    if (j === undefined) parCle.set(cle, i)
    else union(i, j)
  }

  // Une intervention relie son ancien lien (réalisation), son nouveau (explication) et son post connu.
  const cleIntervention = new Map<string, string>()
  links.forEach((link, k) => {
    const cle = `intervention:${k}`
    for (const url of [link.explicationUrl, link.realisationUrl]) {
      const n = normUrl(url)
      if (n) cleIntervention.set(`url:${n}`, cle)
    }
    if (link.gmbPostName) cleIntervention.set(`post:${link.gmbPostName}`, cle)
  })

  posts.forEach((post, i) => {
    const url = normUrl(post.ctaUrl)
    if (url) {
      lier(`url:${url}`, i)
      lier(cleIntervention.get(`url:${url}`) || "", i)
    }
    lier(cleIntervention.get(`post:${post.name}`) || "", i)
    if (post.photoSourceUrl) lier(`photo:${post.photoSourceUrl}`, i)
    const texte = normText(post.summary)
    if (texte.length >= 40) lier(`texte:${texte}`, i)
  })

  const groupes = new Map<number, GmbPost[]>()
  posts.forEach((post, i) => {
    const r = find(i)
    groupes.set(r, [...(groupes.get(r) || []), post])
  })

  const postsConnus = new Set(links.map(l => l.gmbPostName).filter((n): n is string => !!n))
  const result: GmbDoublonGroupe[] = []
  for (const groupe of Array.from(groupes.values())) {
    if (groupe.length < 2) continue
    const tries = [...groupe].sort((a, b) =>
      score(b, postsConnus) - score(a, postsConnus)
      || a.createTime.localeCompare(b.createTime),
    )
    result.push({ garder: tries[0], supprimer: tries.slice(1) })
  }
  return result.sort((a, b) => b.garder.createTime.localeCompare(a.garder.createTime))
}
