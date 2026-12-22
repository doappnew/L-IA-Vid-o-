import { supabaseServer } from "@/lib/supabase/server";
import { isAdminUser } from "@/lib/admin";
import { getAccount } from "@/lib/account";
import { NewProjectForm } from "@/components/NewProjectForm";

export const metadata = { title: "Nouveau projet · DoneStudio-AI" };

/** Le statut administrateur est calculé côté serveur (ADMIN_EMAILS n'est jamais envoyé au navigateur). */
export default async function NewProject({ searchParams }: { searchParams: Promise<{ studio?: string }> }) {
  const { studio } = await searchParams;
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  return <NewProjectForm isAdmin={isAdminUser(data.user)} open={(await getAccount())?.openStudios ?? []} initialStudio={studio} />;
}
