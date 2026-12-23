import { currentUser } from "@/lib/session";
import { isAdminUser } from "@/lib/admin";
import { getAccount } from "@/lib/account";
import { NewProjectForm } from "@/components/NewProjectForm";

export const metadata = { title: "Nouveau projet · DoneStudio-AI" };

/** Le statut administrateur est calculé côté serveur (ADMIN_EMAILS n'est jamais envoyé au navigateur). */
export default async function NewProject({ searchParams }: { searchParams: Promise<{ studio?: string }> }) {
  const [{ studio }, user, acc] = await Promise.all([searchParams, currentUser(), getAccount()]);
  return <NewProjectForm isAdmin={isAdminUser(user)} open={acc?.openStudios ?? []} initialStudio={studio} />;
}
