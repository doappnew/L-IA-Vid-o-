"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { StoryboardDocT, EditedSceneT } from "@/lib/storyboard";
import type { BackgroundT } from "@/lib/color";
import { BackgroundPicker, withReadableText, type CandidateView } from "./BackgroundPicker";

export type ScreenOption = {
  assetId: string; name: string; filename: string; thumbUrl: string | null;
  elements: { index: number; label: string; type: string; x: number; y: number; w: number; h: number }[];
  features: string[];
};
export type StoryboardRow = { id: string; version: number; validated: boolean; content: StoryboardDocT };

const ANIM: Record<string, string> = { none: "Aucune", "zoom-in": "Zoom avant", "zoom-out": "Zoom arrière", "pan-up": "Défilement vers le haut" };
const TRANS: Record<string, string> = { none: "Coupe franche", fade: "Fondu", slide: "Glissement" };

const toEdit = (c: StoryboardDocT): EditedSceneT[] => c.scenes.map((s) => ({
  id: s.id, assetId: s.assetId, durationSec: s.durationSec, title: s.title, caption: s.caption,
  narration: s.narration, animation: s.animation, transition: s.transition,
  elementIndex: s.highlight?.elementIndex ?? null, features: s.features,
}));

export function StoryboardEditor({ projectId, target, storyboard, screens, geminiConfigured, imageCount, candidates, brandPrimary }: {
  projectId: string; target: number; storyboard: StoryboardRow | null; screens: ScreenOption[];
  geminiConfigured: boolean; imageCount: number; candidates: CandidateView[]; brandPrimary: string;
}) {
  const router = useRouter();
  const [scenes, setScenes] = useState<EditedSceneT[]>(storyboard ? toEdit(storyboard.content) : []);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"" | "gen" | "save" | "bg">("");
  const [bg, setBg] = useState<BackgroundT | null>(storyboard?.content.background ?? null);
  const [bgError, setBgError] = useState<string | null>(null);
  const [cands, setCands] = useState<CandidateView[]>(candidates);

  // Chaque réglage du fond est appliqué tout de suite à l'aperçu, avec un texte toujours lisible.
  const changeBg = (next: BackgroundT) => {
    const r = withReadableText(next);
    setBg(r.bg); setBgError(r.error); setDirty(true);
  };

  async function regenerateBg() {
    if (!storyboard) return;
    if (dirty && !confirm("Le nouveau fond sera enregistré tout de suite. Vos autres modifications non enregistrées restent à enregistrer ensuite. Continuer ?")) return;
    setBusy("bg"); setMsg(null);
    const r = await fetch(`/api/projects/${projectId}/background`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ storyboardId: storyboard.id }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg({ type: "err", text: j.error ?? "Échec du Directeur artistique." }); return; }
    setBg(j.background); setBgError(null);
    if (Array.isArray(j.candidates)) setCands(j.candidates);
    setMsg({ type: "ok", text: ["Nouveau fond enregistré.", ...(j.notes ?? [])].join("\n") });
  }
  const [msg, setMsg] = useState<{ type: "err" | "ok"; text: string } | null>(null);
  const byId = new Map(screens.map((s) => [s.assetId, s]));
  const total = Math.round(scenes.reduce((s, q) => s + (Number(q.durationSec) || 0), 0) * 10) / 10;

  const update = (i: number, patch: Partial<EditedSceneT>) => {
    setScenes((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));
    setDirty(true);
  };
  const move = (i: number, d: -1 | 1) => {
    setScenes((l) => { const n = [...l]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
    setDirty(true);
  };
  const remove = (i: number) => { setScenes((l) => l.filter((_, j) => j !== i)); setDirty(true); };
  const add = () => {
    const first = screens[0];
    if (!first) return;
    setScenes((l) => [...l, {
      id: `s${Date.now().toString(36)}`, assetId: first.assetId, durationSec: 4, title: first.name.slice(0, 80) || "Nouvelle scène",
      caption: "", narration: "", animation: "zoom-in", transition: "fade", elementIndex: null, features: [],
    }]);
    setDirty(true);
  };

  async function generate() {
    if (storyboard && !confirm("Générer un nouveau storyboard ? Vos modifications actuelles resteront dans l'ancienne version.")) return;
    setBusy("gen"); setMsg(null);
    const r = await fetch(`/api/projects/${projectId}/storyboard`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg({ type: "err", text: j.error ?? "Échec du Scénariste." }); return; }
    setMsg({ type: "ok", text: `Storyboard v${j.version} créé : ${j.scenes} scène(s).` });
    router.refresh();
  }

  async function save(validate: boolean) {
    if (!storyboard) return;
    setBusy("save"); setMsg(null);
    const r = await fetch(`/api/projects/${projectId}/storyboard`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storyboardId: storyboard.id, scenes: scenes.map((s) => ({ ...s, durationSec: Number(s.durationSec) })), background: bg ?? undefined, validate }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setMsg({ type: "err", text: j.error ?? "Enregistrement impossible." }); return; }
    setDirty(false);
    if (j.background) setBg(j.background); // version corrigée par le serveur (ex. couleur du texte)
    setMsg({ type: "ok", text: [validate ? "Storyboard enregistré et validé." : "Modifications enregistrées.", ...(j.notes ?? [])].join("\n") });
    router.refresh();
  }

  return (
    <div className="card">
      <h2>Storyboard</h2>
      <p className="mut">L'agent Scénariste écrit les scènes à partir de l'analyse de vos captures et de votre demande.
        Il ne peut utiliser que vos écrans : tout ce qui n'y figure pas est signalé, jamais inventé.</p>

      {!geminiConfigured && <p className="err">Gemini n'est pas configuré (clé GEMINI_API_KEY absente côté serveur). Le Scénariste est désactivé.</p>}
      {geminiConfigured && screens.length === 0 && (
        <p className="err">{imageCount ? "Lancez d'abord l'analyse IA de vos captures (section ci-dessus)." : "Importez d'abord des captures d'écran."}</p>
      )}
      <button className="btn" disabled={!!busy || !geminiConfigured || screens.length === 0} onClick={generate}>
        {busy === "gen" ? "Le Scénariste écrit… (jusqu'à 1 min)" : storyboard ? "Régénérer le storyboard" : "Créer le storyboard"}
      </button>
      {msg && <p className={msg.type === "err" ? "err" : "okm"} style={{ whiteSpace: "pre-line" }}>{msg.text}</p>}

      {storyboard && (
        <>
          <div className="row" style={{ marginTop: 20 }}>
            <span className="mut">Version {storyboard.version} · {storyboard.content.source.model}</span>
            <span className="badge">{storyboard.validated && !dirty ? "Validé" : dirty ? "Non enregistré" : "Brouillon"}</span>
          </div>
          <p className={total > target ? "err" : "mut"}>Durée totale : {total} s / {target} s demandées</p>

          {bg && (
            <BackgroundPicker bg={bg} candidates={cands} brandPrimary={brandPrimary}
              thumbUrl={byId.get(scenes[0]?.assetId ?? "")?.thumbUrl ?? screens[0]?.thumbUrl ?? null}
              sampleTitle={scenes[0]?.title || "Titre de la scène"}
              onChange={changeBg} onRegenerate={regenerateBg} regenBusy={busy === "bg"}
              canRegenerate={geminiConfigured && !busy} error={bgError} />
          )}

          {storyboard.content.warnings.length > 0 && (
            <details className="card warn">
              <summary>⚠ {storyboard.content.warnings.length} remarque(s) du Scénariste</summary>
              <ul>{storyboard.content.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </details>
          )}

          {scenes.map((s, i) => {
            const scr = byId.get(s.assetId);
            const el = s.elementIndex != null ? scr?.elements[s.elementIndex] : undefined;
            return (
              <div key={s.id} className="card scene">
                <div className="row">
                  <strong>Scène {i + 1}</strong>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className="btn ghost" aria-label="Monter" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                    <button className="btn ghost" aria-label="Descendre" disabled={i === scenes.length - 1} onClick={() => move(i, 1)}>↓</button>
                    <button className="btn ghost" aria-label="Supprimer la scène" disabled={scenes.length === 1} onClick={() => remove(i)}>✕</button>
                  </div>
                </div>

                {scr?.thumbUrl && (
                  <div className="thumb">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={scr.thumbUrl} alt={scr.name} />
                    {el && <div className="hl" style={{ left: `${el.x * 100}%`, top: `${el.y * 100}%`, width: `${el.w * 100}%`, height: `${el.h * 100}%` }} />}
                  </div>
                )}

                <label>Écran</label>
                <select value={s.assetId} onChange={(e) => update(i, { assetId: e.target.value, elementIndex: null, features: [] })}>
                  {screens.map((o) => <option key={o.assetId} value={o.assetId}>{o.name} ({o.filename})</option>)}
                </select>

                <label>Durée (secondes, 2 à 20)</label>
                <input type="number" inputMode="decimal" min={2} max={20} step={0.5} value={s.durationSec}
                  onChange={(e) => update(i, { durationSec: e.target.value === "" ? 0 : Number(e.target.value) })} />

                <label>Titre affiché</label>
                <input maxLength={80} value={s.title} onChange={(e) => update(i, { title: e.target.value })} />

                <label>Sous-titre</label>
                <input maxLength={160} value={s.caption} onChange={(e) => update(i, { caption: e.target.value })} />

                <label>Texte de la voix off</label>
                <textarea maxLength={600} value={s.narration} onChange={(e) => update(i, { narration: e.target.value })} />

                <label>Mise en évidence</label>
                <select value={s.elementIndex ?? -1} onChange={(e) => update(i, { elementIndex: Number(e.target.value) < 0 ? null : Number(e.target.value) })}>
                  <option value={-1}>Aucune</option>
                  {scr?.elements.map((o) => <option key={o.index} value={o.index}>{o.label} ({o.type})</option>)}
                </select>

                <div className="two">
                  <div>
                    <label>Animation</label>
                    <select value={s.animation} onChange={(e) => update(i, { animation: e.target.value as EditedSceneT["animation"] })}>
                      {Object.entries(ANIM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </div>
                  <div>
                    <label>Transition</label>
                    <select value={s.transition} onChange={(e) => update(i, { transition: e.target.value as EditedSceneT["transition"] })}>
                      {Object.entries(TRANS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </div>
                </div>

                {scr && scr.features.length > 0 && (
                  <>
                    <label>Fonctionnalités montrées</label>
                    {scr.features.map((f) => (
                      <label key={f} className="check">
                        <input type="checkbox" checked={s.features.includes(f)}
                          onChange={(e) => update(i, { features: e.target.checked ? [...s.features, f] : s.features.filter((x) => x !== f) })} />
                        {f}
                      </label>
                    ))}
                  </>
                )}
              </div>
            );
          })}

          <button className="btn ghost" style={{ width: "100%", padding: 14 }} disabled={!!busy || scenes.length >= 30} onClick={add}>+ Ajouter une scène</button>
          <button className="btn" disabled={!!busy || !dirty || !!bgError} onClick={() => save(false)}>
            {busy === "save" ? "Enregistrement…" : "Enregistrer les modifications"}
          </button>
          <button className="btn" style={{ background: "var(--ok)" }} disabled={!!busy || total > target || !!bgError} onClick={() => save(true)}>
            Valider le storyboard
          </button>
        </>
      )}
    </div>
  );
}
