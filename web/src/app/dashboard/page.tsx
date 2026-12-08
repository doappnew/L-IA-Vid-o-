import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { SignOut } from "./SignOut";
import { isAdminUser } from "@/lib/admin";
import { studioOf } from "@/lib/studios";

const STATUS: Record<string, string> = {
  draft: "Brouillon", analyzing: "Analyse", storyboard_ready: "Storyboard prêt",
  rendering: "Rendu en cours", done: "Terminé", failed: "Échec",
};

export default async function Dashboard() {
  const sb = await supabaseServer();
  const { data: projects, error } = await sb
    .from("projects").select("id,name,status,duration_sec,created_at,studio").order("created_at", { ascending: false });
  const { data: auth } = await sb.auth.getUser();
  const admin = isAdminUser(auth.user);

  return (
    <>
      <div className="nav"><span className="logo">Done<b>Studio</b>-AI</span><span className="row">{admin && <Link className="btn ghost" href="/admin">Administration</Link>}<SignOut /></span></div>
      <main className="wrap">
        <div className="row"><h1>Mes projets</h1></div>
        <Link className="btn" href="/projects/new" style={{ marginTop: 0 }}>+ Nouveau projet</Link>
        {error && <p className="err">Erreur de chargement : {error.message}</p>}
        {projects?.length === 0 && <p className="mut">Aucun projet pour le moment. Créez le premier !</p>}
        {projects?.map((p) => (
          <Link key={p.id} href={`/projects/${p.id}`} className="card">
            <div className="row"><strong>{p.name}</strong><span className="row"><span className="badge studio">{studioOf(p.studio).label}</span><span className="badge">{STATUS[p.status] ?? p.status}</span></span></div>
            <div className="mut">{p.duration_sec} s · {new Date(p.created_at).toLocaleDateString("fr-FR")}</div>
          </Link>
        ))}
      </main>
    </>
  );
}
