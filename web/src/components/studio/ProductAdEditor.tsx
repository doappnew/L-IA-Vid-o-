"use client";
import { useState } from "react";
import type { ProductAdDocT } from "@/lib/studio-docs";
import { PRODUCT_AD_MAX } from "@/lib/studio-docs";
import { FormatPicker, MediaSelect, MusicPicker, Range, RowTools, SaveBar, Thumb, TransitionSelect, fmtSec, move, uid, useStudioDoc, type StudioAsset } from "./kit";
import { PaletteFields, VoicePanel } from "./ad-parts";

export function ProductAdEditor({ projectId, initial, validated, assets, formats, ai, tts, audioUrls }: {
  projectId: string; initial: ProductAdDocT; validated: boolean; assets: StudioAsset[]; formats: readonly string[];
  ai: boolean; tts: boolean; audioUrls: Record<string, string | null>;
}) {
  const s = useStudioDoc<ProductAdDocT>(projectId, initial, validated);
  const { doc, update } = s;
  const [gen, setGen] = useState<{ busy: boolean; notes: string[]; err: string; visible: string[] }>({ busy: false, notes: [], err: "", visible: [] });
  const visuals = assets.filter((a) => a.kind === "image" || a.kind === "video");
  const total = doc.scenes.reduce((t, x) => t + x.durationSec, 0);
  const setScene = (i: number, patch: Partial<ProductAdDocT["scenes"][number]>) => update((d) => ({ ...d, scenes: d.scenes.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));

  async function propose() {
    if (doc.scenes.length && !confirm("Remplacer les scènes actuelles par une proposition de l'IA ?")) return;
    setGen({ busy: true, notes: [], err: "", visible: [] });
    const r = await fetch(`/api/projects/${projectId}/studio/generate`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productName: doc.productName, features: doc.features.filter(Boolean), price: doc.price, audience: doc.audience }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setGen({ busy: false, notes: [], err: j.error ?? "Échec de l'IA.", visible: [] }); return; }
    update({ scenes: j.scenes, hooks: j.hooks, cta: j.cta || doc.cta });
    setGen({ busy: false, notes: j.notes ?? [], err: "", visible: j.visible ?? [] });
  }

  return (
    <>
      <div className="card">
        <h2>Votre produit</h2>
        <p className="mut">Seules ces informations et ce qui est visible sur vos photos peuvent apparaître dans la publicité.</p>
        <label htmlFor="pname">Nom du produit</label>
        <input id="pname" value={doc.productName} maxLength={60} onChange={(e) => update({ productName: e.target.value })} />
        <label>Caractéristiques (une par ligne)</label>
        <textarea rows={4} value={doc.features.join("\n")} placeholder={"Rechargeable par USB\nLumière chaude réglable"}
          onChange={(e) => update({ features: e.target.value.split("\n").map((x) => x.slice(0, 120)).slice(0, 12) })} />
        <div className="grid2">
          <label>Prix (facultatif)<input value={doc.price} maxLength={30} placeholder="39 €" onChange={(e) => update({ price: e.target.value })} /></label>
          <label>Appel à l'action<input value={doc.cta} maxLength={40} onChange={(e) => update({ cta: e.target.value })} /></label>
        </div>
        <label>Public cible<input value={doc.audience} maxLength={160} placeholder="Parents de jeunes enfants" onChange={(e) => update({ audience: e.target.value })} /></label>
        <label>Format</label>
        <FormatPicker value={doc.format} formats={formats} onChange={(format) => update({ format })} />
        <label>Couleurs</label>
        <PaletteFields value={doc.palette} onChange={(palette) => update({ palette })} />
        <MusicPicker value={doc.music} onChange={(music) => update({ music })} assets={assets} allowUpload={false} />
      </div>

      <div className="card">
        <h2>Script de vente ({fmtSec(total)} · {PRODUCT_AD_MAX} s max.)</h2>
        <button type="button" className="btn" disabled={!ai || gen.busy || !visuals.length || !doc.productName.trim()} onClick={propose}>{gen.busy ? "Analyse des photos…" : "✨ Analyser et proposer un script"}</button>
        {!ai && <p className="err">IA non configurée : GEMINI_API_KEY absente côté serveur.</p>}
        {gen.err && <p className="err">{gen.err}</p>}
        {gen.visible.length > 0 && <p className="mut">Vu sur vos photos : {gen.visible.join(" · ")}</p>}
        {gen.notes.length > 0 && <div className="mut">{gen.notes.map((n, i) => <div key={i}>⚠ {n}</div>)}</div>}
        {doc.hooks.length > 0 && (
          <>
            <label>Accroches proposées (cliquez pour l'utiliser en première scène)</label>
            <div className="chips">{doc.hooks.map((h, i) => <button key={i} type="button" className="chip" onClick={() => doc.scenes[0] && setScene(0, { title: h.slice(0, 80) })}>{h}</button>)}</div>
          </>
        )}
      </div>

      {doc.scenes.map((sc, i) => {
        const a = assets.find((x) => x.id === sc.assetId);
        return (
          <div className="card scene" key={sc.id}>
            <div className="scene-head"><strong>Scène {i + 1}</strong>
              <RowTools label={`la scène ${i + 1}`} onUp={() => update({ scenes: move(doc.scenes, i, -1) })} onDown={() => update({ scenes: move(doc.scenes, i, 1) })} onDelete={() => update({ scenes: doc.scenes.filter((_, k) => k !== i) })} /></div>
            <div className="scene-media"><Thumb a={a} size={64} /><div style={{ flex: 1 }}><MediaSelect label="Média" value={sc.assetId} assets={visuals} onChange={(assetId) => assetId && setScene(i, { assetId })} /></div></div>
            <label>Titre animé<input value={sc.title} maxLength={80} onChange={(e) => setScene(i, { title: e.target.value })} /></label>
            <label>Texte secondaire<input value={sc.text} maxLength={160} onChange={(e) => setScene(i, { text: e.target.value })} /></label>
            <label>Voix off<textarea value={sc.narration} rows={2} maxLength={300} onChange={(e) => setScene(i, { narration: e.target.value })} /></label>
            {sc.audio && sc.audio.text === sc.narration.trim() && audioUrls[sc.id] ? <audio src={audioUrls[sc.id]!} controls preload="none" style={{ width: "100%" }} /> : sc.narration ? <p className="mut">Voix à générer.</p> : null}
            <div className="grid2">
              <Range label="Durée" value={sc.durationSec} min={1} max={12} step={0.5} suffix=" s" onChange={(v) => setScene(i, { durationSec: v })} />
              <label>Transition<TransitionSelect value={sc.transition} onChange={(transition) => setScene(i, { transition })} /></label>
            </div>
            {a?.kind === "video" && <Range label="Volume de la vidéo" value={sc.volume} min={0} max={1} step={0.05} onChange={(v) => setScene(i, { volume: v })} />}
            <label className="check"><input type="checkbox" checked={sc.showPrice} disabled={!doc.price} onChange={(e) => setScene(i, { showPrice: e.target.checked })} /> Afficher le prix {doc.price ? `(${doc.price})` : "(aucun prix saisi)"}</label>
          </div>
        );
      })}
      <button type="button" className="btn ghost" disabled={!visuals.length || doc.scenes.length >= 12}
        onClick={() => update({ scenes: [...doc.scenes, { id: uid(), assetId: visuals[doc.scenes.length % visuals.length].id, durationSec: 4, title: doc.productName || "", text: "", narration: "", transition: "fade", showPrice: false, volume: 0 }] })}>
        ＋ Ajouter une scène
      </button>
      <VoicePanel projectId={projectId} settings={doc.voice} onSettings={(voice) => update({ voice })} configured={tts} hasNarration={doc.scenes.some((x) => x.narration.trim())}
        beforeGenerate={async () => (await s.save(false)).ok === true} onDone={() => location.reload()} />
      <SaveBar s={s} />
    </>
  );
}
