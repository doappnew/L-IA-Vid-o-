import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { currentUser } from "@/lib/session";
import { studioOf } from "@/lib/studios";
import { projectState } from "@/lib/project-state";
import { Icon } from "@/components/shell/Icon";
import { HeroCarousel } from "@/components/HeroCarousel";
import { cardsFor } from "@/lib/hero";
import { getAccount } from "@/lib/account";
import { isAdminUser } from "@/lib/admin";

export const metadata = { title: "Accueil · DoneStudio-AI" };

function greeting(d = new Date()) {
  const h = Number(new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hour12: false, timeZone: "Europe/Paris" }).format(d));
  return h >= 18 || h < 5 ? "Bonsoir" : "Bonjour";
}

export default async function Dashboard() {
  const sb = await supabaseServer();
  // Tout est demandé en même temps ; les règles de la base ne renvoient que les lignes de la personne connectée.
  const [user, acc, { data: projects, error }, { data: renders }] = await Promise.all([currentUser(), getAccount(),
    sb.from("projects").select("id,name,status,duration_sec,created_at,studio").order("created_at", { ascending: false }),
    sb.from("renders").select("project_id,status,created_at").eq("kind", "final").order("created_at", { ascending: false })]);
  const lastRender = new Map<string, { status: string }>();
  for (const r of renders ?? []) if (!lastRender.has(r.project_id)) lastRender.set(r.project_id, r);
  const cards = cardsFor(isAdminUser(user), acc?.openStudios ?? []);
  const name = (user?.user_metadata?.full_name as string | undefined) ?? user?.email?.split("@")[0] ?? "";

  return (
    <main className="page">
      <section className="dash-hello">
        <p className="mut">{greeting()}{name ? "," : ""}</p>
        <h1>{name || "Bienvenue"}</h1>
      </section>
      <HeroCarousel cards={cards} />
      <Link className="btn cta" href="/projects/new"><Icon name="plus" size={20} /> Nouveau projet</Link>

      <h2 className="sec" id="projets">Projets récents</h2>
      {error && <p className="err">Erreur de chargement : {error.message}</p>}
      {projects?.length === 0 && (
        <div className="card empty"><p>Aucun projet pour le moment.</p><p className="mut">Créez le premier en choisissant un studio.</p></div>
      )}
      <ul className="list">
        {projects?.map((p) => {
          const st = projectState(p.status, lastRender.get(p.id));
          return (
            <li key={p.id}>
              <Link href={`/projects/${p.id}`} className="card item">
                <div className="item-main">
                  <strong>{p.name}</strong>
                  <span className="mut">{studioOf(p.studio).label} · {p.duration_sec} s · {new Date(p.created_at).toLocaleDateString("fr-FR")}</span>
                </div>
                <span className={`state s-${st.key}`}>{st.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
