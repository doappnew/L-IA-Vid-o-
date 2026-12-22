"use client";
import Link from "next/link";
import { TaskProgress } from "@/components/TaskProgress";
import { useCallback, useEffect, useState } from "react";

type R = { id: string; status: "queued" | "running" | "done" | "failed"; progress: number; error: string | null; created_at: string; stale?: boolean };
const LABEL = { queued: "En attente de démarrage sur GitHub…", running: "Rendu en cours", done: "Terminé", failed: "Échec" } as const;

/** Bouton « Générer la vidéo » : lance le rendu, suit la progression (table renders), propose le MP4. */
export function RenderPanel({ projectId, configured, validated, preview = false, title = "Vidéo finale (MP4 1080p)", notReady = "Validez le storyboard avant de générer la vidéo." }: {
  projectId: string; configured: boolean; validated: boolean;
  /** Studios : bouton « Aperçu rapide » (rendu réel en basse définition, même workflow). */
  preview?: boolean; title?: string; notReady?: string;
}) {
  const [render, setRender] = useState<R | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [controlUrl, setControlUrl] = useState<string | null>(null);
  const [prev, setPrev] = useState<R | null>(null);
  const [prevUrl, setPrevUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const refresh = useCallback(async () => {
    const r = await fetch(`/api/projects/${projectId}/render`, { cache: "no-store" });
    if (!r.ok) return;
    const j = await r.json();
    setRender(j.render); setUrl(j.url ?? null); setControlUrl(j.controlUrl ?? null);
    setPrev(j.preview ?? null); setPrevUrl(j.previewUrl ?? null);
  }, [projectId]);

  useEffect(() => { refresh(); }, [refresh]);
  const isActive = (x: R | null) => Boolean(x && (x.status === "running" || (x.status === "queued" && !x.stale)));
  const active = isActive(render), prevActive = isActive(prev);
  useEffect(() => {
    if (!active && !prevActive) return;
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [active, prevActive, refresh]);

  async function start(kind: "final" | "preview" = "final") {
    setBusy(true); setErr("");
    const r = await fetch(`/api/projects/${projectId}/render`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(j.error ?? "Échec du lancement du rendu."); return; }
    if (kind === "final") setUrl(null); else setPrevUrl(null);
    await refresh();
  }

  return (
    <div className="card">
      <h2>{title}</h2>
      {!configured && <p className="err">Rendu vidéo non configuré : la variable GITHUB_TOKEN est absente sur le serveur.</p>}
      {!validated && <p className="mut">{notReady}</p>}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {preview && (
          <button className="btn ghost" type="button" disabled={!configured || !validated || busy || prevActive} onClick={() => start("preview")}>
            {prevActive ? `Aperçu en cours${prev?.status === "running" ? ` : ${prev.progress} %` : "…"}` : "👁 Aperçu rapide"}
          </button>
        )}
        <button className="btn" type="button" disabled={!configured || !validated || busy || active} onClick={() => start("final")}>
          {busy ? "Lancement…" : active ? "Rendu en cours…" : "🎬 Générer la vidéo"}
        </button>
      </div>
      {preview && prev && (
        <div style={{ marginTop: 12 }}>
          <p className={prev.status === "failed" ? "err" : "mut"}>Aperçu : {LABEL[prev.status]}{prev.status === "running" ? ` : ${prev.progress} %` : ""}</p>
          {prevActive && <TaskProgress task={prev.status === "queued" ? { title: "Votre aperçu va démarrer…", note: "Vous pouvez quitter cette page et revenir plus tard." } : { title: "Création de l'aperçu", sent: prev.progress, total: 100, note: "Vous pouvez quitter cette page et revenir plus tard." }} />}
          {prev.status === "failed" && prev.error && <p className="err">{prev.error}</p>}
          {prev.status === "done" && prevUrl && <video src={prevUrl} controls playsInline preload="metadata" style={{ width: "100%", maxHeight: 420, borderRadius: 12, background: "#000" }} />}
        </div>
      )}
      {err && <p className="err" role="alert">{err}{err.startsWith("Limite atteinte") && <> <Link href="/abonnement">Voir les formules</Link></>}</p>}
      {render && (
        <div style={{ marginTop: 12 }}>
          <p className={render.status === "failed" ? "err" : "mut"}>
            {LABEL[render.status]}{render.status === "running" ? ` : ${render.progress} %` : ""}
            {" · "}{new Date(render.created_at).toLocaleString("fr-FR")}
          </p>
          {active && <TaskProgress task={render.status === "queued" ? { title: "Votre vidéo va démarrer…", note: "Vous pouvez quitter cette page : la vidéo continue et apparaîtra dans « Mes vidéos »." }
            : { title: "Création de votre vidéo", sent: render.progress, total: 100, note: "Vous pouvez quitter cette page : la vidéo continue et apparaîtra dans « Mes vidéos »." }} />}
          {render.stale && <p className="err">Le rendu n'a pas démarré après 15 minutes : vérifiez l'onglet Actions de GitHub, puis relancez.</p>}
          {render.status === "failed" && render.error && <p className="err">{render.error}</p>}
          {render.status === "done" && (url
            ? <a className="btn" href={url} download>⬇ Télécharger le MP4</a>
            : <p className="err">Cette vidéo a été supprimée, ou son lien est indisponible. Rechargez la page ou générez-la de nouveau.</p>)}
          {render.status === "done" && controlUrl && (
            <details style={{ marginTop: 10 }}>
              <summary>Vidéo de contrôle du détourage</summary>
              <p className="mut">De gauche à droite : l'original, la transparence (blanc = gardé), la personne détourée, le résultat. Le numéro d'image et l'instant sont en haut à gauche.</p>
              <video src={controlUrl} controls playsInline preload="metadata" style={{ width: "100%", borderRadius: 12, background: "#000" }} />
            </details>)}
          {render.status === "done" && <p className="mut">Le lien est valable 1 heure ; rechargez la page pour en obtenir un nouveau.</p>}
        </div>
      )}
    </div>
  );
}
