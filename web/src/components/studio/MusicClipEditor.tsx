"use client";
import type { MusicClipDocT } from "@/lib/studio-docs";
import { AMBIANCES, MAX_TOTAL_SEC } from "@/lib/studio-docs";
import { FormatPicker, Range, RowTools, SaveBar, Thumb, fmtSec, move, useStudioDoc, type StudioAsset } from "./kit";

/**
 * Clip musical : aucune IA. Les temps forts de VOTRE musique sont mesurés pendant le rendu (scripts/beats.mjs)
 * et chaque coupe tombe exactement sur un temps. La piste d'origine est conservée telle quelle.
 */
export function MusicClipEditor({ projectId, initial, validated, assets, formats }: {
  projectId: string; initial: MusicClipDocT; validated: boolean; assets: StudioAsset[]; formats: readonly string[];
}) {
  const s = useStudioDoc<MusicClipDocT>(projectId, initial, validated);
  const { doc, update } = s;
  const audios = assets.filter((a) => a.kind === "audio" && !a.meta?.voice);
  const visuals = assets.filter((a) => a.kind === "image" || a.kind === "video");
  const unused = visuals.filter((a) => !doc.items.some((it) => it.assetId === a.id));
  const track = audios.find((a) => a.id === doc.music?.assetId);
  const len = track?.meta?.durationSec ?? 0;
  const start = doc.music?.startSec ?? 0, end = Math.min(len || Infinity, doc.music?.endSec ?? len);
  const clip = Math.max(0, Math.min(end - start, MAX_TOTAL_SEC));
  const setItem = (i: number, patch: Partial<MusicClipDocT["items"][number]>) => update((d) => ({ ...d, items: d.items.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));
  const setMusic = (patch: Partial<MusicClipDocT["music"]>) => update((d) => ({ ...d, music: { ...({ volume: 1, startSec: 0, endSec: null, rights: false } as object), ...d.music, ...patch } as MusicClipDocT["music"] }));
  const setLyric = (i: number, patch: Partial<MusicClipDocT["lyrics"][number]>) => update((d) => ({ ...d, lyrics: d.lyrics.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));

  return (
    <>
      <div className="card">
        <h2>Musique</h2>
        <p className="mut">Importez votre morceau (MP3 ou WAV). Il est utilisé tel quel, sans modification.</p>
        <select value={doc.music?.assetId ?? ""} aria-label="Morceau" onChange={(e) => setMusic({ assetId: e.target.value, startSec: 0, endSec: null })}>
          <option value="">Choisir le morceau…</option>
          {audios.map((a) => <option key={a.id} value={a.id}>{a.filename} ({fmtSec(a.meta?.durationSec)})</option>)}
        </select>
        {track?.url && <audio src={track.url} controls preload="none" style={{ width: "100%", marginTop: 8 }} />}
        {track && (
          <>
            <div className="grid2">
              <Range label="Début dans le morceau" value={start} min={0} max={Math.max(0, len - 3)} step={0.5} suffix=" s" onChange={(v) => setMusic({ startSec: v })} />
              <Range label="Fin dans le morceau" value={end} min={Math.min(len, start + 3)} max={len} step={0.5} suffix=" s" onChange={(v) => setMusic({ endSec: v >= len ? null : v })} />
            </div>
            <p className="mut">Durée du clip : {fmtSec(clip)}{end - start > MAX_TOTAL_SEC ? ` (limité à ${MAX_TOTAL_SEC} s)` : ""}.</p>
            <Range label="Volume de la musique" value={doc.music.volume} min={0} max={1} step={0.05} onChange={(v) => setMusic({ volume: v })} />
            <label className="check"><input type="checkbox" checked={doc.music.rights === true} onChange={(e) => setMusic({ rights: e.target.checked as any })} /> J'ai les droits sur cette musique</label>
          </>
        )}
      </div>

      <div className="card">
        <h2>Ambiance et format</h2>
        <div className="chips">
          {Object.entries(AMBIANCES).map(([k, v]) => <button key={k} type="button" className={`chip${doc.ambiance === k ? " on" : ""}`} aria-pressed={doc.ambiance === k} onClick={() => update({ ambiance: k as any })}>{v}</button>)}
        </div>
        <label>Format</label>
        <FormatPicker value={doc.format} formats={formats} onChange={(format) => update({ format })} />
        <label>Rythme des coupes</label>
        <div className="chips">
          {[1, 2, 4, 8].map((n) => <button key={n} type="button" className={`chip${doc.beatsPerCut === n ? " on" : ""}`} aria-pressed={doc.beatsPerCut === n} onClick={() => update({ beatsPerCut: n as any })}>{n} temps</button>)}
        </div>
        <div className="grid2">
          <label>Titre (facultatif)<input value={doc.title} maxLength={60} onChange={(e) => update({ title: e.target.value })} /></label>
          <label>Artiste (facultatif)<input value={doc.artist} maxLength={60} onChange={(e) => update({ artist: e.target.value })} /></label>
        </div>
      </div>

      <div className="card">
        <h2>Images et vidéos ({doc.items.length})</h2>
        <p className="mut">Les médias défilent dans cet ordre et reviennent en boucle jusqu'à la fin de la musique.</p>
        {unused.length > 0 && <button type="button" className="btn ghost" onClick={() => update((d) => ({ ...d, items: [...d.items, ...unused.map((a) => ({ assetId: a.id, beats: null, caption: "", volume: 0 }))] }))}>＋ Ajouter les {unused.length} média(s) importé(s)</button>}
        <ol className="items">
          {doc.items.map((it, i) => {
            const a = assets.find((x) => x.id === it.assetId);
            return (
              <li key={`${it.assetId}-${i}`} className="item">
                <Thumb a={a} size={64} />
                <div className="item-body">
                  <div className="scene-head"><strong>{i + 1}. {a?.filename ?? "Média supprimé"}</strong>
                    <RowTools label={`le média ${i + 1}`} onUp={() => update({ items: move(doc.items, i, -1) })} onDown={() => update({ items: move(doc.items, i, 1) })} onDelete={() => update({ items: doc.items.filter((_, k) => k !== i) })} /></div>
                  <select value={it.beats ?? ""} aria-label="Durée en temps" onChange={(e) => setItem(i, { beats: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">Durée : rythme général ({doc.beatsPerCut} temps)</option>
                    {[1, 2, 3, 4, 6, 8, 12, 16].map((n) => <option key={n} value={n}>Durée : {n} temps</option>)}
                  </select>
                  {a?.kind === "video" && <Range label="Volume de la vidéo" value={it.volume} min={0} max={1} step={0.05} onChange={(v) => setItem(i, { volume: v })} />}
                  <input value={it.caption} maxLength={80} placeholder="Texte à l'écran (facultatif)" aria-label="Texte à l'écran" onChange={(e) => setItem(i, { caption: e.target.value })} />
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="card">
        <h2>Paroles (facultatif)</h2>
        <p className="mut">Seulement les paroles que vous écrivez, avec leur moment d'apparition dans le clip.</p>
        {doc.lyrics.map((l, i) => (
          <div key={i} className="lyric">
            <input type="number" min={0} step={0.1} value={l.start} aria-label="Début (s)" onChange={(e) => setLyric(i, { start: Number(e.target.value) })} />
            <input type="number" min={0} step={0.1} value={l.end} aria-label="Fin (s)" onChange={(e) => setLyric(i, { end: Number(e.target.value) })} />
            <input value={l.text} maxLength={200} aria-label="Paroles" onChange={(e) => setLyric(i, { text: e.target.value })} />
            <button type="button" className="icon-btn danger" aria-label="Supprimer la ligne" onClick={() => update({ lyrics: doc.lyrics.filter((_, k) => k !== i) })}>✕</button>
          </div>
        ))}
        <button type="button" className="btn ghost" onClick={() => { const last = doc.lyrics[doc.lyrics.length - 1]; const st = last ? last.end : 0; update({ lyrics: [...doc.lyrics, { start: st, end: Math.round((st + 3) * 10) / 10, text: "" }] }); }}>＋ Ajouter une ligne</button>
      </div>
      <SaveBar s={s} />
    </>
  );
}
