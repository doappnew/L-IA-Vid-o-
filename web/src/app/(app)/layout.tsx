import { supabaseServer } from "@/lib/supabase/server";
import { AppShell } from "@/components/shell/AppShell";

export const dynamic = "force-dynamic";

/** Toutes les pages privées s'affichent dans la coque d'application. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  const initial = (data.user?.email ?? "?").charAt(0).toUpperCase();
  return <AppShell initial={initial}>{children}</AppShell>;
}
