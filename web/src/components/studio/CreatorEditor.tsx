"use client";
import { useEffect, useState } from "react";
import type { CreatorDocT } from "@/lib/studio-docs";
import { CREATOR_MAX_SEC, CLEAN_LABEL, CUT_QUALITY } from "@/lib/studio-docs";
import { DECORS, decorImage, decorThumb } from "@/lib/library";
import { FormatPicker, SaveBar, Thumb, fmtSec, useStudioDoc, type StudioAsset } from "./kit";
import { PaletteFields } from "./ad-parts";
import { PlacementEditor } from "./PlacementEditor";

export function CreatorEditor({ projectId, initial, validated, assets, formats, ai }: {
  projectId: string; initial: CreatorDocT; validated: boolean; assets: StudioAsset[]; formats: readonly string[]; ai: boolean;
}) {
  const s = useStudioDoc<CreatorDocT>(projectId, initial, validated);
  const { doc, update } = s;
  const videos = assets.filter((a) => a.kind === "video");
  const images = assets.filter((a) => a.kind === "image");
  const src = videos.find((a) => a.id === doc.sourceAssetId);
  // La vidéo importée est choisie automatiquement.
  const firstVideo = videos.find((a) => a.meta?.durationSec)?.id;
  useEffect(() => { if (!doc.sourceAssetId && firstVideo) update({ sourceAssetId: firstVideo }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [firstVideo, doc.sourceAssetId]);
  const bg = doc.background;
  const decorUrl = bg.source === "library" ? decorImage(bg.id) : images.find((a) => a.id === bg.assetId)?.url ?? null;
  // Changer de décor, de vidéo ou de format annule un placement qui ne correspond plus.
  const RESET = { placement: null, front: [], decorView: { x: 0.5, y: 0.5, zoom: 1 } } as const;
  const chooseDecor = (background: CreatorDocT["background"]) => update({ background, ...RESET, front: [] });
  const [bgErr, setBgErr] = useState("");
  const [busy, setBusy] = useState("");

  async function subtitles() {
    if (!doc.sourceAssetId) return;
    setBusy("Transcription de votre voix…"); setBgErr("");
    const r = await fetch(`/api/projects/${projectId}/studio/transcribe`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetId: doc.sourceAssetId }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) setBgErr(j.error ?? "Transcription impossible."); else update({ subtitles: j.subtitles, subtitlesOn: true });
  }
  return (
    <>
      <div className="card">
        <h2>1. Votre vidéo</h2>
        <p className="card notice"><strong>Une personne doit être visible à l'image.</strong> Ce studio garde la personne et remplace tout le reste. Pour une vidéo sans personne (écran, produit, logo), choisissez « Publicité produit ».</p>
        <p className="mut">Une vidéo où vous parlez, {CREATOR_MAX_SEC} s maximum, avec le son. Le son et la voix d'origine sont conservés. Pour un bon résultat : filmez-vous de face, bien éclairé, téléphone posé.</p>
        <select value={doc.sourceAssetId ?? ""} aria-label="Vidéo source" onChange={(e) => update({ sourceAssetId: e.target.value || null, placement: null, keep: [], erase: [] })}>
          <option value="">{videos.length ? "Choisir la vidéo…" : "Aucune vidéo importée"}</option>
          {videos.map((a) => <option key={a.id} value={a.id}>{a.filename} ({fmtSec(a.meta?.durationSec)})</option>)}
        </select>
        {src?.url && <video src={src.url} controls playsInline preload="metadata" style={{ width: "100%", maxHeight: 320, marginTop: 8, borderRadius: 12, background: "#000" }} />}
      </div>

      <div className="card">
        <h2>2. Nouveau décor</h2>
        <p className="mut">Votre arrière-plan est remplacé automatiquement et gratuitement pendant la création de la vidéo. Comptez environ 30 minutes pour 1 minute de vidéo : vous pouvez fermer la page, la vidéo continue.</p>
        <div className="decors">
          {DECORS.map((d) => {
            const on = doc.background.source === "library" && doc.background.id === d.id;
            return <button key={d.id} type="button" className={`decor${on ? " on" : ""}`} aria-pressed={on} onClick={() => chooseDecor({ source: "library", id: d.id })}>
              <img src={decorThumb(d.id)} alt="" loading="lazy" /><span>{d.title}</span></button>;
          })}
          {images.map((a) => {
            const on = doc.background.source === "upload" && doc.background.assetId === a.id;
            return <button key={a.id} type="button" className={`decor${on ? " on" : ""}`} aria-pressed={on} onClick={() => chooseDecor({ source: "upload", assetId: a.id })}>
              <Thumb a={a} size={96} /><span>{a.filename}</span></button>;
          })}
        </div>
        <p className="mut">Vous pouvez aussi importer votre propre image de décor (PNG ou JPG).</p>
        <details>
          <summary>Réglages du détourage</summary>
          <label>Qualité
            <select value={doc.quality} onChange={(e) => update({ quality: e.target.value as CreatorDocT["quality"] })}>
              {Object.entries(CUT_QUALITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label>Suppression des traces de l'ancienne image
            <select value={doc.clean} onChange={(e) => update({ clean: e.target.value as CreatorDocT["clean"] })}>
              {Object.entries(CLEAN_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <p className="mut">Efface le voile et les couleurs de l'ancien décor autour de la personne. Le résultat est meilleur si le téléphone est posé pendant la vidéo.</p>
          <label className="check"><input type="checkbox" checked={doc.keepObjects} onChange={(e) => update({ keepObjects: e.target.checked })} /> Chercher aussi les objets tenus en main</label>
          <p className="mut">À cocher seulement si un objet (micro, téléphone, sac) disparaît. Le détourage est fait pour les personnes : avec cette option, un morceau de l'ancien décor peut rester.</p>
          <label className="check"><input type="checkbox" checked={doc.debugViews} onChange={(e) => update({ debugViews: e.target.checked })} /> Créer aussi la vidéo de contrôle</label>
          <p className="mut">Elle montre côte à côte : l'original, la transparence, la personne détourée et le résultat.</p>
        </details>
      </div>

      <div className="card">
        <h2>3. Placer la personne</h2>
        <label>Format</label>
        <FormatPicker value={doc.format} formats={formats} onChange={(format) => update({ format, ...RESET, front: [] })} />
        {src?.url ? <PlacementEditor key={src.id} projectId={projectId} doc={doc} update={update} videoUrl={src.url} decorUrl={decorUrl} decorId={bg.source === "library" ? bg.id : null} ai={ai} />
          : <p className="mut">Importez d'abord votre vidéo : vous pourrez ensuite placer la personne ici.</p>}
      </div>

      <div className="card">
        <h2>4. Titre et sous-titres</h2>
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
