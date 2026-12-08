"use client";
// Briques communes des éditeurs de studio : état du document, enregistrement, musique, format, médias.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MUSIC, musicUrl } from "@/lib/library";
import { TRANSITION_LABEL } from "@/lib/studio-docs";

export type StudioAsset = {
  id: string; kind: "image" | "video" | "logo" | "audio" | "pdf"; filename: string; url: string | null;
  meta: { durationSec?: number; width?: number; height?: number; hasAudio?: boolean; voice?: boolean } | null;
  /** Captures analysées (publicité application) : fonctionnalités et éléments visibles. */
  features?: string[]; elements?: string[];
};

export const fmtSec = (s?: number | null) => (s == null ? "?" : `${Math.round(s * 10) / 10} s`);
export const uid = () => Math.random().toString(36).slice(2, 9);

/** Document en cours d'édition + enregistrement / validation côté serveur (zod + vérification des médias). */
export function useStudioDoc<T extends Record<string, any>>(projectId: string, initial: T, initiallyValidated: boolean) {
  const router = useRouter();
  const [doc, setDoc] = useState<T>(initial);
  const [dirty, setDirty] = useState(false);
  const [validated, setValidated] = useState(initiallyValidated);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [ok, setOk] = useState("");
  const update = (patch: Partial<T> | ((d: T) => T)) => {
    setDoc((d) => (typeof patch === "function" ? patch(d) : { ...d, ...patch }));
    setDirty(true); setValidated(false); setOk("");
  };
  async function save(validate: boolean, next?: T) {
    setBusy(true); setErrors([]); setWarnings([]); setOk("");
    const r = await fetch(`/api/projects/${projectId}/studio`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doc: next ?? doc, validate }) });
    const j = await r.json().catch(() => ({ errors: ["Réponse illisible du serveur."] }));
    setBusy(false);
    setErrors(j.errors ?? []); setWarnings(j.warnings ?? []);
    if (j.ok) {
      if (j.doc) setDoc(j.doc);
      setDirty(false); setValidated(Boolean(j.validated));
      if (!j.errors?.length) setOk(j.validated ? `Montage validé (${fmtSec(j.totalSec)}) : vous pouvez lancer l'aperçu ou la vidéo.` : "Enregistré.");
      router.refresh();
    }
    return j;
  }
  return { doc, setDoc, update, dirty, validated, busy, errors, warnings, ok, save, setErrors };
}

export function SaveBar({ s }: { s: ReturnType<typeof useStudioDoc<any>> }) {
  return (
    <div className="card savebar">
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button className="btn ghost" type="button" disabled={s.busy} onClick={() => s.save(false)}>💾 Enregistrer</button>
        <button className="btn" type="button" disabled={s.busy} onClick={() => s.save(true)}>{s.busy ? "Vérification…" : "✅ Valider le montage"}</button>
      </div>
      <p className="mut" style={{ margin: "8px 0 0" }}>{s.validated ? "Montage validé." : s.dirty ? "Modifications non enregistrées." : "Non validé."}</p>
      {s.ok && <p className="ok">{s.ok}</p>}
      {s.errors.length > 0 && <div className="err" role="alert">{s.errors.map((e, i) => <div key={i}>• {e}</div>)}</div>}
      {s.warnings.length > 0 && <div className="mut">{s.warnings.map((e, i) => <div key={i}>⚠ {e}</div>)}</div>}
    </div>
  );
}

export function FormatPicker({ value, formats, onChange }: { value: string; formats: readonly string[]; onChange: (f: any) => void }) {
  const label: Record<string, string> = { "9:16": "Vertical 9:16", "16:9": "Horizontal 16:9", "1:1": "Carré 1:1" };
  return (
    <div className="seg" role="radiogroup" aria-label="Format">
      {formats.map((f) => (
        <button key={f} type="button" role="radio" aria-checked={value === f} className={value === f ? "on" : ""} onClick={() => onChange(f)}>
          <span className={`fmt fmt-${f.replace(":", "x")}`} />{label[f]}
        </button>
      ))}
    </div>
  );
}

export function TransitionSelect({ value, onChange, id }: { value: string; onChange: (v: any) => void; id?: string }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Transition">
      {Object.entries(TRANSITION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  );
}

export function Range({ label, value, min, max, step, onChange, suffix = "" }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <label className="range">
      <span>{label} : <strong>{Math.round(value * 100) / 100}{suffix}</strong></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/** Musique : bibliothèque originale libre de droits, ou fichier importé (droits à confirmer). */
export function MusicPicker({ value, onChange, assets, allowUpload = true, allowNone = true }: {
  value: any; onChange: (v: any) => void; assets: StudioAsset[]; allowUpload?: boolean; allowNone?: boolean;
}) {
  const audios = assets.filter((a) => a.kind === "audio" && !a.meta?.voice);
  const cur = value?.source === "library" ? `lib:${value.id}` : value?.source === "upload" ? `up:${value.assetId}` : "none";
  const set = (k: string) => {
    if (k === "none") return onChange(null);
    const [t, id] = k.split(":");
    onChange(t === "lib" ? { source: "library", id, volume: value?.volume ?? 0.5 } : { source: "upload", assetId: id, volume: value?.volume ?? 0.6, rights: false });
  };
  const previewUrl = value?.source === "library" ? musicUrl(value.id) : value?.source === "upload" ? audios.find((a) => a.id === value.assetId)?.url : null;
  return (
    <div>
      <label htmlFor="music">Musique de fond</label>
      <select id="music" value={cur} onChange={(e) => set(e.target.value)}>
        {allowNone && <option value="none">Aucune musique</option>}
        <optgroup label="Bibliothèque libre de droits (originale)">
          {MUSIC.map((m) => <option key={m.id} value={`lib:${m.id}`}>{m.title} · {m.mood} · {m.bpm} BPM</option>)}
        </optgroup>
        {allowUpload && audios.length > 0 && <optgroup label="Vos musiques importées">
          {audios.map((a) => <option key={a.id} value={`up:${a.id}`}>{a.filename} ({fmtSec(a.meta?.durationSec)})</option>)}
        </optgroup>}
      </select>
      {previewUrl && <audio src={previewUrl} controls preload="none" style={{ width: "100%", marginTop: 8 }} />}
      {value && <Range label="Volume de la musique" value={value.volume} min={0} max={1} step={0.05} onChange={(v) => onChange({ ...value, volume: v })} />}
      {value?.source === "upload" && (
        <label className="check"><input type="checkbox" checked={value.rights === true} onChange={(e) => onChange({ ...value, rights: e.target.checked })} />
          J'ai les droits sur cette musique</label>
      )}
    </div>
  );
}

/** Vignette d'un média (photo ou vidéo) avec sa durée réelle. */
export function Thumb({ a, size = 72 }: { a?: StudioAsset | null; size?: number }) {
  if (!a) return <div className="sthumb empty" style={{ width: size, height: size }}>?</div>;
  return (
    <div className="sthumb" style={{ width: size, height: size }}>
      {a.url && (a.kind === "video"
        ? <video src={`${a.url}#t=0.5`} muted playsInline preload="metadata" />
        : <img src={a.url} alt={a.filename} loading="lazy" />)}
      {a.kind === "video" && <span className="dur">▶ {fmtSec(a.meta?.durationSec)}</span>}
    </div>
  );
}

/** Choix d'un média du projet. */
export function MediaSelect({ value, assets, onChange, kinds = ["image", "video"], label, allowNone = false }: {
  value: string | null; assets: StudioAsset[]; onChange: (id: string | null) => void; kinds?: string[]; label: string; allowNone?: boolean;
}) {
  const list = assets.filter((a) => kinds.includes(a.kind));
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} aria-label={label}>
      {allowNone && <option value="">Aucun média</option>}
      {!allowNone && !value && <option value="">Choisir…</option>}
      {list.map((a) => <option key={a.id} value={a.id}>{a.kind === "video" ? "🎞 " : "🖼 "}{a.filename}{a.kind === "video" ? ` (${fmtSec(a.meta?.durationSec)})` : ""}</option>)}
    </select>
  );
}

/** Déplacer un élément d'une liste. */
export function move<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const out = [...list]; [out[i], out[j]] = [out[j], out[i]];
  return out;
}

export function RowTools({ onUp, onDown, onDelete, label }: { onUp: () => void; onDown: () => void; onDelete: () => void; label: string }) {
  return (
    <div className="rowtools">
      <button type="button" className="icon-btn" onClick={onUp} aria-label={`Monter ${label}`}>↑</button>
      <button type="button" className="icon-btn" onClick={onDown} aria-label={`Descendre ${label}`}>↓</button>
      <button type="button" className="icon-btn danger" onClick={onDelete} aria-label={`Supprimer ${label}`}>✕</button>
    </div>
  );
}
