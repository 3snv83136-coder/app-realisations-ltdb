import { NextResponse, type NextRequest } from "next/server"
import { SMS_REVIEW_LINK } from "@/lib/review-url"

/**
 * Liens courts à partager (avis Google + Pages Jaunes).
 * Pages Jaunes passe par la redirection publique /avis-pj : le lien de
 * sollicitation complet (qui contient des paramètres de compte) n'est
 * jamais diffusé tel quel.
 */
export function GET(req: NextRequest) {
  const pagesJaunes = process.env.SMS_PAGES_JAUNES_URL?.trim() || `${req.nextUrl.origin}/avis-pj`
  return NextResponse.json({ google: SMS_REVIEW_LINK, pagesJaunes })
}
