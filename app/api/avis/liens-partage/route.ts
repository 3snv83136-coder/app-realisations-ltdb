import { NextResponse } from "next/server"
import { SMS_PAGES_JAUNES_LINK, SMS_REVIEW_LINK } from "@/lib/review-url"

/**
 * Liens courts à partager (avis Google + Pages Jaunes).
 * Pages Jaunes passe par la redirection publique /avis-pj : le lien de
 * sollicitation complet (qui contient l'adresse e-mail du compte) n'est
 * jamais diffusé tel quel.
 */
export function GET() {
  return NextResponse.json({ google: SMS_REVIEW_LINK, pagesJaunes: SMS_PAGES_JAUNES_LINK })
}
