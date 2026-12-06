import { redirect } from "next/navigation"

/** Ancienne porte « ADMIN OF THE WORLD » : les modules sont désormais dans CRM plus. */
export default function AdminWorldPage() {
  redirect('/crm-plus')
}
