import Link from "next/link";
import Image from "next/image";
import { supabaseServer } from "@/lib/supabase/server";
import { studioOf } from "@/lib/studios";
import { projectState } from "@/lib/project-state";
import { Icon } from "@/components/shell/Icon";
import { HeroCarousel } from "@/components/HeroCarousel";
import { buildSlides } from "@/lib/hero";
import { isAdminUser } from "@/lib/admin";

export const metadata = { title: "Accueil · DoneStudio-AI" };

function greeting(d = new Date()) {
  const h = Number(new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hour12: false, timeZone: "Europe/Paris" }).format(d));
  return h >= 18 || h < 5 ? "Bonsoir" : "Bonjour";
}

export default async function Dashboard() {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  const { data: projects, error } = await sb
    .from("projects").select("id,name,status,duration_sec,created_at,studio").order("created_at", { ascending: false });
  const ids = (projects ?? []).map((p) => p.id);
  const { data: renders } = ids.length
    ? await sb.from("renders").select("project_id,status,created_at").eq("kind", "final").in("project_id", ids).order("created_at", { ascending: false })
    : { data: [] };
  const lastRender = new Map<string, { status: string }>();
  for (const r of renders ?? []) if (!lastRender.has(r.project_id)) lastRender.set(r.project_id, r);
  // Dernières vidéos terminées (liens signés d'une heure) pour la première diapositive du carrousel.
  const { data: doneRows } = await sb.from("renders").select("id,output_path,project_id,projects(name)")
    .eq("status", "done").eq("kind", "final").not("output_path", "is", null).order("created_at", { ascending: false }).limit(3);
  const done = (doneRows ?? []) as unknown as { id: string; output_path: string; projects: { name: string } | null }[];
  const signed = done.length ? (await sb.storage.from("media").createSignedUrls(done.map((r) => r.output_path), 3600)).data ?? [] : [];
  const slides = buildSlides(done.map((r, i) => ({ id: r.id, url: signed[i]?.signedUrl ?? null, name: r.projects?.name ?? "Vidéo" })), isAdminUser(auth.user));
  const name = (auth.user?.user_metadata?.full_name as string | undefined) ?? auth.user?.email?.split("@")[0] ?? "";

  return (
    <main className="page">
      <HeroCarousel slides={slides} />
      <section className="hello">
        <Image src="/logo-complet.png" alt="DoneStudio" width={88} height={88} className="hello-logo" priority />
        <div>
          <p className="mut">{greeting()}{name ? "," : ""}</p>
          <h1>{name || "Bienvenue"}</h1>
        </div>
      </section>
      <Link className="btn cta" href="/projects/new"><Icon name="plus" size={20} /> Nouveau projet</Link>

      <h2 className="sec">Projets récents</h2>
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
