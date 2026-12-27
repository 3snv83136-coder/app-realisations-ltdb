import { auth } from "@/lib/auth"
import { homePathForRole, isTechApiAllowed, isTechPageAllowed } from "@/lib/auth-routes"
import { isDemoAccessActive } from "@/lib/demo-access"
import { isCompteTechActive } from "@/lib/comptes-tech"
import {
  CHEMISAGE_HOME,
  isChemisageApiAllowed,
  isChemisagePageAllowed,
} from "@/lib/acces-chemisage"
import { NextResponse } from "next/server"

const INTERVENTION_FICHE = /^\/intervention\/([^/]+)$/

/** Comparaison en temps constant (Edge runtime — pas de node:crypto ici). */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

const PUBLIC_PREFIXES = [
  "/login",
  "/api/auth",
  "/api/health",
  "/api/calendar.ics",
  "/api/oauth",
  "/api/proxy-image",
  "/api/notify-client/stop-review",
  "/api/quote-complementaire/stop-reminders",
  "/api/facture/stop-reminders",
  "/api/cron/",
  "/avis-pj", // SMS avis Pages Jaunes (redirection publique)
  "/fiche-contact", // fiche contact publique (SMS de recommandation)
  "/acces/", // lien d'accès collègue (le jeton est vérifié à la connexion)
]

/** Cookies de session Auth.js (v5 et anciens noms next-auth, http et https). */
const SESSION_COOKIES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
]

/**
 * Déconnexion forcée (accès révoqué) : efface la session et renvoie
 * directement sur /login avec le message, sans la page de confirmation
 * « Signout » en anglais d'Auth.js.
 */
function forcedLogout(origin: string): NextResponse {
  const res = NextResponse.redirect(new URL("/login?revoked=1", origin))
  for (const name of SESSION_COOKIES) {
    res.cookies.set(name, "", { path: "/", maxAge: 0, secure: name.startsWith("__Secure-") })
    for (let i = 0; i < 5; i++) res.cookies.set(`${name}.${i}`, "", { path: "/", maxAge: 0, secure: name.startsWith("__Secure-") })
  }
  return res
}

export default auth(async (req) => {
  const { pathname } = req.nextUrl
  const role = req.auth?.user?.role
  const isDemo = req.auth?.user?.isDemo === true

  if (!process.env.AUTH_USER_1 && !process.env.AUTH_TECH_1) {
    return NextResponse.next()
  }

  if (PUBLIC_PREFIXES.some(p => pathname === p || pathname.startsWith(p))) {
    return NextResponse.next()
  }

  const internal = req.headers.get("x-internal-auth")
  const internalSecret = process.env.INTERNAL_API_SECRET || process.env.NEXTAUTH_SECRET
  if (internal && internalSecret && constantTimeEqual(internal, internalSecret)) {
    return NextResponse.next()
  }

  if (!req.auth) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
    }
    const loginUrl = new URL("/login", req.nextUrl.origin)
    loginUrl.searchParams.set("callbackUrl", pathname + req.nextUrl.search)
    // Cookie de session présent mais refusé : accès coupé ou session expirée
    if (SESSION_COOKIES.some(n => req.cookies.has(n))) loginUrl.searchParams.set("revoked", "1")
    return NextResponse.redirect(loginUrl)
  }

  // Accès démo révoqué ou expiré → déconnexion forcée
  if (isDemo) {
    const login = req.auth.user?.name || ""
    const stillActive = login ? await isDemoAccessActive(login) : false
    if (!stillActive) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "Accès révoqué", revoked: true }, { status: 401 })
      }
      return forcedLogout(req.nextUrl.origin)
    }
  }

  // Compte technicien en base désactivé → déconnexion forcée
  if (req.auth.user?.isDbTech === true) {
    const login = req.auth.user?.name || ""
    const stillActive = login ? await isCompteTechActive(login) : false
    if (!stillActive) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "Compte désactivé", revoked: true }, { status: 401 })
      }
      return forcedLogout(req.nextUrl.origin)
    }
  }

  const demoMgmtBlocked =
    pathname.startsWith("/acces-demo")
    || pathname.startsWith("/connexions")
    || pathname.startsWith("/api/connexions")
    || pathname.startsWith("/visites-ia")
    || pathname.startsWith("/api/llm-visites")
    || pathname.startsWith("/admin")
    || pathname.startsWith("/api/admin")
    || pathname.startsWith("/reglages")
    || pathname.startsWith("/comptabilite")
    || pathname.startsWith("/api/comptabilite")
    || pathname.startsWith("/rh")
    || pathname.startsWith("/api/rh")
    || pathname.startsWith("/historique")
    || pathname.startsWith("/api/historique")
    || (pathname.startsWith("/api/demo-access") && !pathname.startsWith("/api/demo-access/check"))

  if (isDemo && demoMgmtBlocked) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Accès refusé" }, { status: 403 })
    }
    return NextResponse.redirect(new URL("/", req.nextUrl.origin))
  }

  // Collègue chemisage : uniquement l'onglet Devis Chemisage. La révocation
  // est vérifiée dans le callback jwt (lib/auth.ts) : un lien coupé n'a plus de session.
  if (role === "chemisage") {
    if (pathname.startsWith("/api/")) {
      if (!isChemisageApiAllowed(pathname)) {
        return NextResponse.json({ error: "Accès refusé" }, { status: 403 })
      }
    } else if (!isChemisagePageAllowed(pathname)) {
      return NextResponse.redirect(new URL(CHEMISAGE_HOME, req.nextUrl.origin))
    }
    return NextResponse.next()
  }

  if (role === "tech") {
    if (pathname === "/" || pathname === "/mes-interventions") {
      return NextResponse.redirect(new URL(homePathForRole("tech"), req.nextUrl.origin))
    }
    const ficheMatch = pathname.match(INTERVENTION_FICHE)
    if (ficheMatch) {
      return NextResponse.redirect(
        new URL(`/intervention/${ficheMatch[1]}/terrain`, req.nextUrl.origin),
      )
    }
    if (pathname.startsWith("/api/")) {
      if (!isTechApiAllowed(pathname)) {
        return NextResponse.json({ error: "Accès refusé" }, { status: 403 })
      }
    } else if (!isTechPageAllowed(pathname)) {
      return NextResponse.redirect(new URL(homePathForRole("tech"), req.nextUrl.origin))
    }
  }

  return NextResponse.next()
})

export const config = {
  // "/api/:path*" force TOUTES les routes API à passer par l'auth, y compris
  // celles dont un segment dynamique contient un point (ex. /api/x/1.2) qui
  // échappaient à l'ancien matcher "tout sauf les chemins avec un point".
  matcher: [
    // Sauf /api/auth : le wrapper auth() ré-émet le cookie de session courant
    // sur chaque réponse, ce qui écrasait la nouvelle session posée par la
    // connexion (lien collègue) et empêchait la déconnexion.
    "/api/:path((?!auth/).*)",
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.).*)",
  ],
}
