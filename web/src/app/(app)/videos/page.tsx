import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { renderLabel } from "@/lib/project-state";
import { deleteRender } from "@/lib/delete-render";
import { Icon } from "@/components/shell/Icon";

export const metadata = { title: "Mes vidéos · DoneStudio-AI" };

type Row = { id: string; status: string; progress: number | null; output_path: string | null; error: string | null; created_at: string; project_id: string; projects: { name: string } | null };

/** Suppression en deux temps : ouvrir, puis confirmer. */
function DeleteVideo({ id }: { id: string }) {
  return (
    <details className="del">
      <summary><Icon name="trash" size={18} /> Supprimer</summary>
      <form action={deleteRender}><input type="hidden" name="render" value={id} />
        <p className="mut">Cette vidéo sera effacée définitivement et l'espace libéré. Votre projet est conservé.</p>
        <button className="btn ghost danger wide">Oui, supprimer</button></form>
    </details>
  );
}

export default async function Videos({ searchParams }: { searchParams: Promise<{ erreur?: string; supprimee?: string }> }) {
  const q = await searchParams;
  const sb = await supabaseServer();
  const { data, error } = await sb.from("renders")
    .select("id,status,progress,output_path,error,created_at,project_id,projects(name)")
    .eq("kind", "final").order("created_at", { ascending: false }).limit(100);
  const rows = (data ?? []) as unknown as Row[];
  const finished = rows.filter((r) => r.status === "done" && r.output_path);
  const others = rows.filter((r) => r.status !== "done" && (r.status !== "failed" || Date.now() - new Date(r.created_at).getTime() < 86_400_000)); // un échec reste affiché 24 h
  // Liens signés d'une heure, créés côté serveur : lecture et téléchargement (jamais mis en cache par l'application).
  const links = finished.length ? await sb.storage.from("media").createSignedUrls(finished.map((r) => r.output_path!), 3600) : null;
  // Fichier effacé par son propriétaire : la vidéo n'est plus listée (en cas de panne du stockage, tout reste affiché).
  const kept = finished.map((r, i) => ({ r, url: links?.data?.[i]?.signedUrl ?? null })).filter((x) => x.url || !links?.data).slice(0, 40);
  const done = kept.map((x) => x.r), play = kept.map((x) => ({ signedUrl: x.url }));
  // Même lien signé, avec le nom du fichier à télécharger : une seule demande au stockage pour toutes les vidéos.
  const dl = kept.map(({ r, url }) => url && `${url}&download=${encodeURIComponent(`${(r.projects?.name ?? "video").replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40)}.mp4`)}`);

  return (
    <main className="page">
      <h1>Mes vidéos</h1>
      {q.supprimee && <p className="ok" role="status">Supprimé.</p>}
      {q.erreur && <p className="err" role="alert">Suppression impossible pour le moment. Réessayez.</p>}
      {error && <p className="err">Erreur de chargement : {error.message}</p>}
      {!error && done.length + others.length === 0 && (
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
              {dl[i] && <a className="btn small" href={dl[i]}><Icon name="download" size={18} /> Télécharger</a>}
              <Link className="btn small ghost" href={`/projects/${r.project_id}`}>Ouvrir le projet</Link>
            </div>
            <DeleteVideo id={r.id} />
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
