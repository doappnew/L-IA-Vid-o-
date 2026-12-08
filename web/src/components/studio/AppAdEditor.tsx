"use client";
import { useState } from "react";
import type { AppAdDocT } from "@/lib/studio-docs";
import { APP_AD_MAX, APP_AD_MIN } from "@/lib/studio-docs";
import { FormatPicker, MediaSelect, MusicPicker, Range, RowTools, SaveBar, Thumb, TransitionSelect, fmtSec, move, uid, useStudioDoc, type StudioAsset } from "./kit";
import { PaletteFields, VoicePanel } from "./ad-parts";

const KIND = { hook: "Accroche", problem: "Problème", feature: "Fonctionnalité", cta: "Appel à l'action" } as const;

export function AppAdEditor({ projectId, initial, validated, assets, formats, ai, tts, audioUrls }: {
  projectId: string; initial: AppAdDocT; validated: boolean; assets: StudioAsset[]; formats: readonly string[];
  ai: boolean; tts: boolean; audioUrls: Record<string, string | null>;
}) {
  const s = useStudioDoc<AppAdDocT>(projectId, initial, validated);
  const { doc, update } = s;
  const [gen, setGen] = useState<{ busy: boolean; notes: string[]; err: string }>({ busy: false, notes: [], err: "" });
  const screens = assets.filter((a) => a.kind === "image" && a.features);
  const total = doc.scenes.reduce((t, x) => t + x.durationSec, 0);
  const setScene = (i: number, patch: Partial<AppAdDocT["scenes"][number]>) => update((d) => ({ ...d, scenes: d.scenes.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));

  async function propose() {
    if (doc.scenes.some((x) => x.title) && !confirm("Remplacer les scènes actuelles par une proposition de l'IA ?")) return;
    setGen({ busy: true, notes: [], err: "" });
    const r = await fetch(`/api/projects/${projectId}/studio/generate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setGen({ busy: false, notes: [], err: j.error ?? "Échec de l'IA." }); return; }
    update({ scenes: j.scenes });
    setGen({ busy: false, notes: j.notes ?? [], err: "" });
  }

  return (
    <>
      <div className="card">
        <h2>Réglages</h2>
        <label htmlFor="appName">Nom de l'application</label>
        <input id="appName" value={doc.appName} maxLength={60} onChange={(e) => update({ appName: e.target.value })} />
        <label>Format</label>
        <FormatPicker value={doc.format} formats={formats} onChange={(format) => update({ format })} />
        <label>Couleurs</label>
        <PaletteFields value={doc.palette} onChange={(palette) => update({ palette })} />
        <MusicPicker value={doc.music} onChange={(music) => update({ music })} assets={assets} />
      </div>

      <div className="card">
        <h2>Script ({fmtSec(total)} · {APP_AD_MIN} à {APP_AD_MAX} s)</h2>
        <p className="mut">L'IA ne cite que les fonctionnalités trouvées dans l'analyse de vos captures. Tout chiffre, prix ou promesse absent de vos fichiers est refusé.</p>
        <button type="button" className="btn" disabled={!ai || gen.busy || !screens.length} onClick={propose}>{gen.busy ? "Écriture du script…" : "✨ Proposer un script"}</button>
        {!ai && <p className="err">IA non configurée : GEMINI_API_KEY absente côté serveur.</p>}
        {ai && !screens.length && <p className="mut">Importez puis analysez vos captures pour obtenir une proposition.</p>}
        {gen.err && <p className="err">{gen.err}</p>}
        {gen.notes.length > 0 && <div className="mut">{gen.notes.map((n, i) => <div key={i}>⚠ {n}</div>)}</div>}
      </div>

      {doc.scenes.map((sc, i) => {
        const shot = assets.find((a) => a.id === sc.assetId);
        return (
          <div className="card scene" key={sc.id}>
            <div className="scene-head">
              <strong>Scène {i + 1}</strong>
              <select value={sc.kind} aria-label="Type de scène" onChange={(e) => setScene(i, { kind: e.target.value as any })}>
                {Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <RowTools label={`la scène ${i + 1}`} onUp={() => update({ scenes: move(doc.scenes, i, -1) })} onDown={() => update({ scenes: move(doc.scenes, i, 1) })}
                onDelete={() => update({ scenes: doc.scenes.filter((_, k) => k !== i) })} />
            </div>
            <label>Titre affiché<input value={sc.title} maxLength={80} onChange={(e) => setScene(i, { title: e.target.value })} /></label>
            <label>Texte secondaire<input value={sc.text} maxLength={160} onChange={(e) => setScene(i, { text: e.target.value })} /></label>
            <label>Voix off<textarea value={sc.narration} maxLength={300} rows={2} onChange={(e) => setScene(i, { narration: e.target.value })} /></label>
            {sc.audio && sc.audio.text === sc.narration.trim() && audioUrls[sc.id]
              ? <audio src={audioUrls[sc.id]!} controls preload="none" style={{ width: "100%" }} />
              : sc.narration ? <p className="mut">Voix à générer.</p> : null}
            <div className="scene-media">
              <Thumb a={shot} size={64} />
              <div style={{ flex: 1 }}>
                <MediaSelect label="Capture" value={sc.assetId} assets={screens.length ? screens : assets} kinds={["image"]} allowNone={sc.kind !== "feature"}
                  onChange={(assetId) => setScene(i, { assetId, featureIndex: null, elementIndex: null })} />
                {shot?.features && sc.kind === "feature" && (
                  <select value={sc.featureIndex ?? ""} aria-label="Fonctionnalité" onChange={(e) => setScene(i, { featureIndex: e.target.value === "" ? null : Number(e.target.value) })}>
                    <option value="">Fonctionnalité de la capture…</option>
                    {shot.features.map((f, k) => <option key={k} value={k}>{f}</option>)}
                  </select>
                )}
                {shot?.elements && shot.elements.length > 0 && (
                  <select value={sc.elementIndex ?? ""} aria-label="Élément à entourer" onChange={(e) => setScene(i, { elementIndex: e.target.value === "" ? null : Number(e.target.value) })}>
                    <option value="">Pas d'élément entouré</option>
                    {shot.elements.map((f, k) => <option key={k} value={k}>Entourer : {f}</option>)}
                  </select>
                )}
              </div>
            </div>
            <div className="grid2">
              <Range label="Durée" value={sc.durationSec} min={1} max={12} step={0.5} suffix=" s" onChange={(v) => setScene(i, { durationSec: v })} />
              <label>Transition d'entrée<TransitionSelect value={sc.transition} onChange={(transition) => setScene(i, { transition })} /></label>
            </div>
          </div>
        );
      })}
      <button type="button" className="btn ghost" disabled={doc.scenes.length >= 10}
        onClick={() => update({ scenes: [...doc.scenes, { id: uid(), kind: "feature", durationSec: 4, title: "", text: "", narration: "", assetId: null, featureIndex: null, elementIndex: null, transition: "fade" }] })}>
        ＋ Ajouter une scène
      </button>

      <VoicePanel projectId={projectId} settings={doc.voice} onSettings={(voice) => update({ voice })} configured={tts} hasNarration={doc.scenes.some((x) => x.narration.trim())}
        beforeGenerate={async () => (await s.save(false)).ok === true} onDone={() => location.reload()} />
      <SaveBar s={s} />
    </>
  );
}
