"use client";
import { useCallback, useEffect, useState } from "react";
import type { CreatorDocT } from "@/lib/studio-docs";
import { CREATOR_MAX_SEC } from "@/lib/studio-docs";
import { DECORS, decorThumb } from "@/lib/library";
import { FormatPicker, SaveBar, Thumb, fmtSec, useStudioDoc, type StudioAsset } from "./kit";
import { PaletteFields } from "./ad-parts";

type Job = { id: string; asset_id: string; provider: string; status: "queued" | "running" | "done" | "failed"; cost_estimate_usd: number | null; error: string | null; created_at: string };
type BgState = { providers: { id: string; label: string; envVar: string; configured: boolean }[]; provider: string | null; estimate: Record<string, number> | null; durationSec: number | null; job: Job | null };
const STATUS = { queued: "En file d'attente", running: "Détourage en cours…", done: "Terminé", failed: "Échec" } as const;

export function CreatorEditor({ projectId, initial, validated, assets, formats, ai }: {
  projectId: string; initial: CreatorDocT; validated: boolean; assets: StudioAsset[]; formats: readonly string[]; ai: boolean;
}) {
  const s = useStudioDoc<CreatorDocT>(projectId, initial, validated);
  const { doc, update } = s;
  const videos = assets.filter((a) => a.kind === "video");
  const images = assets.filter((a) => a.kind === "image");
  const src = videos.find((a) => a.id === doc.sourceAssetId);
  const [bg, setBg] = useState<BgState | null>(null);
  const [bgErr, setBgErr] = useState("");
  const [busy, setBusy] = useState("");

  const refresh = useCallback(async () => {
    const r = await fetch(`/api/projects/${projectId}/bg-removal${doc.sourceAssetId ? `?assetId=${doc.sourceAssetId}` : ""}`, { cache: "no-store" });
    const j = await r.json().catch(() => null);
    if (r.ok && j) setBg(j); else setBgErr(j?.error ?? "État du détourage indisponible.");
  }, [projectId, doc.sourceAssetId]);
  useEffect(() => { refresh(); }, [refresh]);
  const jobForSrc = bg?.job && bg.job.asset_id === doc.sourceAssetId ? bg.job : null;
  const running = jobForSrc && (jobForSrc.status === "queued" || jobForSrc.status === "running");
  useEffect(() => { if (!running) return; const t = setInterval(refresh, 6000); return () => clearInterval(t); }, [running, refresh]);

  async function launch(provider?: string) {
    if (!doc.sourceAssetId) return;
    setBusy("Lancement…"); setBgErr("");
    const r = await fetch(`/api/projects/${projectId}/bg-removal`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetId: doc.sourceAssetId, provider }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) setBgErr(j.error ?? "Lancement impossible."); else await refresh();
  }
  async function subtitles() {
    if (!doc.sourceAssetId) return;
    setBusy("Transcription de votre voix…"); setBgErr("");
    const r = await fetch(`/api/projects/${projectId}/studio/transcribe`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetId: doc.sourceAssetId }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) setBgErr(j.error ?? "Transcription impossible."); else update({ subtitles: j.subtitles, subtitlesOn: true });
  }
  const provider = bg?.providers.find((p) => p.id === bg.provider);
  const cost = bg?.estimate && bg.provider ? bg.estimate[bg.provider] : null;

  return (
    <>
      <div className="card">
        <h2>1. Votre vidéo</h2>
        <p className="mut">Une vidéo où vous parlez, {CREATOR_MAX_SEC} s maximum, avec le son. Le son et la voix d'origine sont conservés.</p>
        <select value={doc.sourceAssetId ?? ""} aria-label="Vidéo source" onChange={(e) => update({ sourceAssetId: e.target.value || null })}>
          <option value="">Choisir la vidéo…</option>
          {videos.map((a) => <option key={a.id} value={a.id}>{a.filename} ({fmtSec(a.meta?.durationSec)})</option>)}
        </select>
        {src?.url && <video src={src.url} controls playsInline preload="metadata" style={{ width: "100%", maxHeight: 320, marginTop: 8, borderRadius: 12, background: "#000" }} />}
      </div>

      <div className="card">
        <h2>2. Suppression de l'arrière-plan</h2>
        {bg && !bg.provider && (
          <div className="err" role="alert">
            Non configurée : ajoutez la variable <strong>REPLICATE_API_TOKEN</strong> dans Render (ou <strong>BRIA_API_KEY</strong> en secours).
          </div>
        )}
        {bg && <ul className="cfg">{bg.providers.map((p) => <li key={p.id}>{p.configured ? "✅" : "⛔"} {p.label} — {p.envVar} {p.configured ? "présente" : "absente"}</li>)}</ul>}
        {provider && src && cost != null && <p><strong>Coût estimé :</strong> environ {cost.toFixed(3)} $ pour {fmtSec(bg?.durationSec)} ({provider.label}). Estimation, la facture réelle peut varier.</p>}
        <button type="button" className="btn" disabled={!provider || !src || !!running || !!busy} onClick={() => launch()}>
          {running ? STATUS[jobForSrc!.status] : jobForSrc?.status === "done" ? "Relancer le détourage" : "✂ Supprimer l'arrière-plan"}
        </button>
        {jobForSrc && <p className={jobForSrc.status === "failed" ? "err" : "mut"}>État : {STATUS[jobForSrc.status]}{jobForSrc.error ? ` — ${jobForSrc.error}` : ""}</p>}
        {running && <progress style={{ width: "100%" }} />}
      </div>

      <div className="card">
        <h2>3. Nouveau décor</h2>
        <div className="decors">
          {DECORS.map((d) => {
            const on = doc.background.source === "library" && doc.background.id === d.id;
            return <button key={d.id} type="button" className={`decor${on ? " on" : ""}`} aria-pressed={on} onClick={() => update({ background: { source: "library", id: d.id } })}>
              <img src={decorThumb(d.id)} alt="" /><span>{d.title}</span></button>;
          })}
          {images.map((a) => {
            const on = doc.background.source === "upload" && doc.background.assetId === a.id;
            return <button key={a.id} type="button" className={`decor${on ? " on" : ""}`} aria-pressed={on} onClick={() => update({ background: { source: "upload", assetId: a.id } })}>
              <Thumb a={a} size={96} /><span>{a.filename}</span></button>;
          })}
        </div>
        <p className="mut">Vous pouvez aussi importer votre propre image de décor (PNG ou JPG).</p>
      </div>

      <div className="card">
        <h2>4. Titre, sous-titres et format</h2>
        <label>Format</label>
        <FormatPicker value={doc.format} formats={formats} onChange={(format) => update({ format })} />
        <label>Titre au début (facultatif)<input value={doc.title} maxLength={60} onChange={(e) => update({ title: e.target.value })} /></label>
        <label>Couleurs</label>
        <PaletteFields value={doc.palette} onChange={(palette) => update({ palette })} />
        <button type="button" className="btn ghost" disabled={!ai || !src || !!busy} onClick={subtitles}>💬 Générer les sous-titres automatiques</button>
        {!ai && <p className="err">Transcription non configurée : GEMINI_API_KEY absente côté serveur.</p>}
        <label className="check"><input type="checkbox" checked={doc.subtitlesOn} onChange={(e) => update({ subtitlesOn: e.target.checked })} /> Afficher les sous-titres</label>
        {doc.subtitles.map((c, i) => (
          <div key={i} className="lyric">
            <span className="mut">{c.start.toFixed(1)}–{c.end.toFixed(1)} s</span>
            <input value={c.text} maxLength={200} aria-label={`Sous-titre ${i + 1}`} onChange={(e) => update({ subtitles: doc.subtitles.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} />
          </div>
        ))}
        {busy && <p className="mut" role="status">{busy}</p>}
        {bgErr && <p className="err">{bgErr}</p>}
      </div>
      <SaveBar s={s} />
    </>
  );
}
