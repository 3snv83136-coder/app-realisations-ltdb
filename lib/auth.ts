import NextAuth from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { verifyCredentials } from "@/lib/auth-users"
import { getSupabaseOrNull } from "@/lib/supabase"
import { extractRequestGeo, logConnexion } from "@/lib/connexions-log"
import { isAccesChemisageSessionActive } from "@/lib/acces-chemisage"

async function lookupTechnicienIdByLogin(login: string): Promise<string | null> {
  const sb = getSupabaseOrNull()
  if (!sb) return null
  const { data } = await sb
    .from("techniciens")
    .select("id, nom")
    .eq("actif", true)
  if (!data?.length) return null
  const aliases: Record<string, string> = {
    technicien1: "technicien 1",
    "technicien-1": "technicien 1",
  }
  const needle = aliases[login.trim().toLowerCase()] || login.trim().toLowerCase()
  const exact = data.find(t => (t.nom || "").trim().toLowerCase() === needle)
  if (exact) return exact.id
  const slug = data.find(t =>
    (t.nom || "").trim().toLowerCase().replace(/\s+/g, ".") === needle
    || (t.nom || "").trim().toLowerCase().replace(/\s+/g, "") === needle.replace(/\./g, ""),
  )
  return slug?.id ?? null
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      credentials: {
        username: { label: "Identifiant", type: "text" },
        password: { label: "Mot de passe", type: "password" },
      },
      async authorize(credentials, request) {
        const username = credentials?.username as string | undefined
        const password = credentials?.password as string | undefined
        const account = await verifyCredentials(
          username || "",
          password,
          lookupTechnicienIdByLogin,
        )
        if (!account) return null
        await logConnexion(account, extractRequestGeo(request))
        return {
          id: account.id,
          name: account.login,
          role: account.role,
          technicienId: account.technicienId,
          isDemo: account.isDemo ?? false,
          isDbTech: account.isDbTech ?? false,
        }
      },
    }),
  ],
  pages: { signIn: "/login" },
  session: { strategy: "jwt" },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role
        token.technicienId = user.technicienId ?? null
        token.isDemo = user.isDemo ?? false
        token.isDbTech = user.isDbTech ?? false
        return token
      }
      // Lien collègue coupé ou expiré : la session est refusée et son cookie
      // effacé partout (pages, API, /api/auth/session), pas seulement ignoré.
      if (token.role === "chemisage") {
        const active = await isAccesChemisageSessionActive(typeof token.name === "string" ? token.name : "")
        if (!active) return null
      }
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role
        session.user.technicienId = token.technicienId ?? null
        session.user.isDemo = token.isDemo ?? false
        session.user.isDbTech = token.isDbTech ?? false
      }
      return session
    },
  },
})
