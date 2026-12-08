"use client";
import type { BirthdayDocT } from "@/lib/studio-docs";
import { THEMES } from "@/lib/studio-docs";
import { FormatPicker, MusicPicker, Range, RowTools, SaveBar, Thumb, TransitionSelect, fmtSec, move, useStudioDoc, type StudioAsset } from "./kit";

/** Anniversaire : aucune IA. Médias dans l'ordre choisi, durées, volume, thème, prénom, message, musique. */
export function BirthdayEditor({ projectId, initial, validated, assets, formats }: {
  projectId: string; initial: BirthdayDocT; validated: boolean; assets: StudioAsset[]; formats: readonly string[];
}) {
  const s = useStudioDoc<BirthdayDocT>(projectId, initial, validated);
  const { doc, update } = s;
  const visuals = assets.filter((a) => a.kind === "image" || a.kind === "video");
  const unused = visuals.filter((a) => !doc.items.some((it) => it.assetId === a.id));
  const total = doc.titleSec + doc.endSec + doc.items.reduce((t, x) => t + x.durationSec, 0);
  const setItem = (i: number, patch: Partial<BirthdayDocT["items"][number]>) => update((d) => ({ ...d, items: d.items.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));
  const add = (list: StudioAsset[]) => update((d) => ({ ...d, items: [...d.items, ...list.map((a) => ({
    assetId: a.id, durationSec: a.kind === "video" ? Math.min(10, Math.max(1, Math.floor(a.meta?.durationSec ?? 4))) : 4,
    caption: "", volume: a.kind === "video" ? 0.5 : 0, transition: "fade" as const }))] }));

  return (
    <>
      <div className="card">
        <h2>Anniversaire</h2>
        <label htmlFor="bname">Prénom</label>
        <input id="bname" value={doc.name} maxLength={40} onChange={(e) => update({ name: e.target.value })} placeholder="Camille" />
        <label htmlFor="bmsg">Message</label>
        <textarea id="bmsg" value={doc.message} maxLength={240} rows={2} onChange={(e) => update({ message: e.target.value })} placeholder="Plein de bonheur pour cette nouvelle année !" />
        <label>Thème</label>
        <div className="chips">
          {Object.entries(THEMES).map(([k, v]) => (
            <button key={k} type="button" className={`chip${doc.theme === k ? " on" : ""}`} aria-pressed={doc.theme === k} onClick={() => update({ theme: k as BirthdayDocT["theme"] })}>{v}</button>
          ))}
        </div>
        <label>Format</label>
        <FormatPicker value={doc.format} formats={formats} onChange={(format) => update({ format })} />
        <div className="grid2">
          <Range label="Titre d'ouverture" value={doc.titleSec} min={2} max={8} step={0.5} suffix=" s" onChange={(v) => update({ titleSec: v })} />
          <Range label="Carte de fin" value={doc.endSec} min={2} max={10} step={0.5} suffix=" s" onChange={(v) => update({ endSec: v })} />
        </div>
        <MusicPicker value={doc.music} onChange={(music) => update({ music })} assets={assets} />
      </div>

      <div className="card">
        <h2>Montage ({doc.items.length} média(s) · {fmtSec(total)})</h2>
        {unused.length > 0 && <button type="button" className="btn ghost" onClick={() => add(unused)}>＋ Ajouter les {unused.length} média(s) importé(s)</button>}
        {!visuals.length && <p className="mut">Importez d'abord vos photos et vidéos.</p>}
        <ol className="items">
          {doc.items.map((it, i) => {
            const a = assets.find((x) => x.id === it.assetId);
            return (
              <li key={`${it.assetId}-${i}`} className="item">
                <Thumb a={a} size={72} />
                <div className="item-body">
                  <div className="scene-head"><strong>{i + 1}. {a?.filename ?? "Média supprimé"}</strong>
                    <RowTools label={`le média ${i + 1}`} onUp={() => update({ items: move(doc.items, i, -1) })} onDown={() => update({ items: move(doc.items, i, 1) })}
                      onDelete={() => update({ items: doc.items.filter((_, k) => k !== i) })} /></div>
                  <Range label="Durée" value={it.durationSec} min={1} max={a?.kind === "video" ? Math.min(30, Math.max(1, Math.floor(a.meta?.durationSec ?? 30))) : 30} step={0.5} suffix=" s" onChange={(v) => setItem(i, { durationSec: v })} />
                  {a?.kind === "video" && <Range label="Volume de la vidéo" value={it.volume} min={0} max={1} step={0.05} onChange={(v) => setItem(i, { volume: v })} />}
                  <input value={it.caption} maxLength={80} placeholder="Légende (facultatif)" aria-label="Légende" onChange={(e) => setItem(i, { caption: e.target.value })} />
                  <TransitionSelect value={it.transition} onChange={(transition) => setItem(i, { transition })} />
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <SaveBar s={s} />
    </>
  );
}
