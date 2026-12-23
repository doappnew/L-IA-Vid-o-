import { StudioGrid } from "@/components/shell/StudioGrid";
import { currentUser } from "@/lib/session";
import { getAccount } from "@/lib/account";
import { isAdminUser } from "@/lib/admin";

export const metadata = { title: "Studios · DoneStudio-AI" };

export default async function Studios() {
  const [user, acc] = await Promise.all([currentUser(), getAccount()]);
  return (
    <main className="page">
      <h1>Studios</h1>
      <p className="mut">Choisissez le type de vidéo à créer.</p>
      <StudioGrid isAdmin={isAdminUser(user)} open={acc?.openStudios ?? []} />
    </main>
  );
}
