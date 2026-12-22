import { StudioGrid } from "@/components/shell/StudioGrid";
import { supabaseServer } from "@/lib/supabase/server";
import { getAccount } from "@/lib/account";
import { isAdminUser } from "@/lib/admin";

export const metadata = { title: "Studios · DoneStudio-AI" };

export default async function Studios() {
  const { data } = await (await supabaseServer()).auth.getUser();
  return (
    <main className="page">
      <h1>Studios</h1>
      <p className="mut">Choisissez le type de vidéo à créer.</p>
      <StudioGrid isAdmin={isAdminUser(data.user)} open={(await getAccount())?.openStudios ?? []} />
    </main>
  );
}
