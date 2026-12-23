import { currentUser } from "@/lib/session";
import { redirect } from "next/navigation";
import { getAccount, getSettings } from "@/lib/account";
import { SignOut } from "@/components/shell/SignOut";
import { AppShell } from "@/components/shell/AppShell";

export const dynamic = "force-dynamic";

/** Toutes les pages privées s'affichent dans la coque d'application. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, acc] = await Promise.all([currentUser(), getAccount()]);
  if (!user) redirect("/login"); // vérification réelle de la connexion (le proxy ne fait qu'un premier tri)
  const initial = (user.email ?? "?").charAt(0).toUpperCase();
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
