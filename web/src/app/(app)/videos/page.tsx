import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { renderLabel } from "@/lib/project-state";
import { Icon } from "@/components/shell/Icon";

export const metadata = { title: "Mes vidéos · DoneStudio-AI" };

type Row = { id: string; status: string; progress: number | null; output_path: string | null; error: string | null; created_at: string; project_id: string; projects: { name: string } | null };

export default async function Videos() {
  const sb = await supabaseServer();
  const { data, error } = await sb.from("renders")
    .select("id,status,progress,output_path,error,created_at,project_id,projects(name)")
    .eq("kind", "final").order("created_at", { ascending: false }).limit(30);
  const rows = (data ?? []) as unknown as Row[];
  const done = rows.filter((r) => r.status === "done" && r.output_path);
  const others = rows.filter((r) => !(r.status === "done" && r.output_path));
  // Liens signés d'une heure, créés côté serveur : lecture et téléchargement (jamais mis en cache par l'application).
  const play = done.length ? (await sb.storage.from("media").createSignedUrls(done.map((r) => r.output_path!), 3600)).data ?? [] : [];
  const dl = await Promise.all(done.map((r) => sb.storage.from("media")
    .createSignedUrl(r.output_path!, 3600, { download: `${(r.projects?.name ?? "video").replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40)}.mp4` })));

  return (
    <main className="page">
      <h1>Mes vidéos</h1>
      {error && <p className="err">Erreur de chargement : {error.message}</p>}
      {!error && rows.length === 0 && (
        <div className="card empty"><p>Aucune vidéo pour le moment.</p><p className="mut">Générez une vidéo depuis un projet : elle apparaîtra ici.</p></div>
      )}
      <div className="gallery">
        {done.map((r, i) => (
          <article key={r.id} className="card video">
            {play[i]?.signedUrl
              ? <video controls playsInline preload="metadata" src={play[i].signedUrl} />
              : <div className="video-ph">Aperçu indisponible</div>}
            <div className="video-meta">
              <div className="item-main">
                <strong>{r.projects?.name ?? "Projet"}</strong>
                <span className="mut">{new Date(r.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span>
              </div>
              <span className="state s-done">{renderLabel(r.status)}</span>
            </div>
            <div className="video-actions">
              {dl[i]?.data?.signedUrl && <a className="btn small" href={dl[i].data!.signedUrl}><Icon name="download" size={18} /> Télécharger</a>}
              <Link className="btn small ghost" href={`/projects/${r.project_id}`}>Ouvrir le projet</Link>
            </div>
          </article>
        ))}
      </div>
      {others.length > 0 && (
        <>
          <h2 className="sec">En cours et échecs</h2>
          <ul className="list">
            {others.map((r) => (
              <li key={r.id}>
                <Link href={`/projects/${r.project_id}`} className="card item">
                  <div className="item-main">
                    <strong>{r.projects?.name ?? "Projet"}</strong>
                    <span className="mut">{new Date(r.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}{r.error ? ` · ${r.error.slice(0, 80)}` : ""}</span>
                  </div>
                  <span className={`state ${r.status === "failed" ? "s-failed" : "s-rendering"}`}>{renderLabel(r.status, r.progress)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
