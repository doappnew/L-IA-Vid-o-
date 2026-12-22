import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { isAdminUser } from "@/lib/admin";
import { getAccount } from "@/lib/account";
import { configStatus } from "@/lib/config";
import { SignOut } from "@/components/shell/SignOut";
import { Icon } from "@/components/shell/Icon";

export const metadata = { title: "Compte · DoneStudio-AI" };

export default async function Account() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  const u = data.user;
  const { count } = await sb.from("projects").select("id", { count: "exact", head: true });
  const c = configStatus();
  const acc = await getAccount();
  const mark = (b: boolean) => (b ? "✓" : "✕");
  return (
    <main className="page">
      <h1>Compte</h1>
      <div className="card profile">
        <span className="avatar big">{(u?.email ?? "?").charAt(0).toUpperCase()}</span>
        <div className="item-main">
          <strong>{u?.email ?? "—"}</strong>
          <span className="mut">Inscrit le {u?.created_at ? new Date(u.created_at).toLocaleDateString("fr-FR") : "—"} · {count ?? 0} projet(s)</span>
        </div>
      </div>
      {isAdminUser(u) && (
        <Link className="card item" href="/admin">
          <span className="row" style={{ justifyContent: "flex-start" }}><Icon name="shield" /> <strong>Administration</strong></span>
          <Icon name="arrow" size={20} />
        </Link>
      )}
      <Link className="card item" href="/abonnement">
        <span className="item-main"><strong>Abonnement</strong><span className="mut">{acc?.admin ? "Administrateur, sans limite" : `Formule ${acc?.plan.name ?? "—"}`}</span></span>
        <Icon name="arrow" size={20} />
      </Link>
      {isAdminUser(u) && (
        <div className="card cfg">
          <strong>État de la configuration</strong>
          <ul className="mut">
            <li>{mark(c.supabase)} Comptes et stockage (Supabase)</li>
            <li>{mark(c.gemini)} Analyse, Scénariste et voix off (Gemini){c.gemini ? "" : " : GEMINI_API_KEY manquante côté serveur"}</li>
            <li>{mark(c.github)} Rendu vidéo MP4{c.github ? "" : " : GITHUB_TOKEN manquante côté serveur"}</li>
          </ul>
        </div>
      )}
      <SignOut />
      <p className="mut legal-links"><Link href="/conditions">Conditions d'utilisation</Link> · <Link href="/confidentialite">Confidentialité</Link></p>
    </main>
  );
}
