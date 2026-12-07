"use client";
import { useCallback, useEffect, useState } from "react";

type R = { id: string; status: "queued" | "running" | "done" | "failed"; progress: number; error: string | null; created_at: string; stale?: boolean };
const LABEL = { queued: "En attente de démarrage sur GitHub…", running: "Rendu en cours", done: "Terminé", failed: "Échec" } as const;

/** Bouton « Générer la vidéo » : lance le rendu, suit la progression (table renders), propose le MP4. */
export function RenderPanel({ projectId, configured, validated }: { projectId: string; configured: boolean; validated: boolean }) {
  const [render, setRender] = useState<R | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const refresh = useCallback(async () => {
    const r = await fetch(`/api/projects/${projectId}/render`, { cache: "no-store" });
    if (!r.ok) return;
    const j = await r.json();
    setRender(j.render); setUrl(j.url ?? null);
  }, [projectId]);

  useEffect(() => { refresh(); }, [refresh]);
  const active = render && (render.status === "running" || (render.status === "queued" && !render.stale));
  useEffect(() => {
    if (!active) return;
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [active, refresh]);

  async function start() {
    setBusy(true); setErr("");
    const r = await fetch(`/api/projects/${projectId}/render`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(j.error ?? "Échec du lancement du rendu."); return; }
    setUrl(null); await refresh();
  }

  return (
    <div className="card">
      <h2>Vidéo finale (MP4 1080p)</h2>
      {!configured && <p className="err">Rendu vidéo non configuré : la variable GITHUB_TOKEN est absente sur le serveur.</p>}
      {!validated && <p className="mut">Validez le storyboard avant de générer la vidéo.</p>}
      <button className="btn" type="button" disabled={!configured || !validated || busy || !!active} onClick={start}>
        {busy ? "Lancement…" : active ? "Rendu en cours…" : "🎬 Générer la vidéo"}
      </button>
      {err && <p className="err" role="alert">{err}</p>}
      {render && (
        <div style={{ marginTop: 12 }}>
          <p className={render.status === "failed" ? "err" : "mut"}>
            {LABEL[render.status]}{render.status === "running" ? ` : ${render.progress} %` : ""}
            {" · "}{new Date(render.created_at).toLocaleString("fr-FR")}
          </p>
          {active && <progress max={100} value={render.status === "queued" ? undefined : render.progress} style={{ width: "100%" }} />}
          {render.stale && <p className="err">Le rendu n'a pas démarré après 15 minutes : vérifiez l'onglet Actions de GitHub, puis relancez.</p>}
          {render.status === "failed" && render.error && <p className="err">{render.error}</p>}
          {render.status === "done" && (url
            ? <a className="btn" href={url} download>⬇ Télécharger le MP4</a>
            : <p className="err">Vidéo terminée mais lien de téléchargement indisponible : rechargez la page.</p>)}
          {render.status === "done" && <p className="mut">Le lien est valable 1 heure ; rechargez la page pour en obtenir un nouveau.</p>}
        </div>
      )}
    </div>
  );
}
