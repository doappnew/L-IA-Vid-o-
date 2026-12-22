import { supabaseServer } from "@/lib/supabase/server";
import { getAccount, getSettings } from "@/lib/account";
import { SignOut } from "@/components/shell/SignOut";
import { AppShell } from "@/components/shell/AppShell";

export const dynamic = "force-dynamic";

/** Toutes les pages privées s'affichent dans la coque d'application. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  const initial = (data.user?.email ?? "?").charAt(0).toUpperCase();
  const acc = await getAccount();
  if (acc?.blocked) {
    const s = await getSettings();
    const contact = [s.contact_email, s.contact_phone].filter(Boolean).join(" · ");
    return (
      <AppShell initial={initial}>
        <main className="page">
          <h1>Compte suspendu</h1>
          <div className="card notice"><p>Votre compte est suspendu.{acc.blockedReason && ` Motif : ${acc.blockedReason}`}</p>{contact && <p>Contact : {contact}</p>}</div>
          <SignOut />
        </main>
      </AppShell>
    );
  }
  return <AppShell initial={initial}>{children}</AppShell>;
}
