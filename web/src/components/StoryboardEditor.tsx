"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { StoryboardDocT, EditedSceneT } from "@/lib/storyboard";
import type { BackgroundT } from "@/lib/color";
import { BackgroundPicker, withReadableText, type CandidateView } from "./BackgroundPicker";
import { VOICES, TONES, SPEEDS, DEFAULT_VOICE, durationIssues, type SceneAudioT, type VoiceSettingsT } from "@/lib/voice";
import { countWords, wordBudget } from "@/lib/pace";
import { StepsEditor } from "./StepsEditor";

type Proposal = { id: string; before: string; after: string; budget: number; words: number; fits: boolean };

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
  layout: s.layout,
  steps: s.steps.map((st) => ({ elementIndex: st.elementIndex, startRatio: st.startRatio, style: st.style, text: st.text })),
}));

export function StoryboardEditor({ projectId, target, storyboard, screens, geminiConfigured, imageCount, candidates, brandPrimary, audioUrls, tts }: {
  projectId: string; target: number; storyboard: StoryboardRow | null; screens: ScreenOption[];
  geminiConfigured: boolean; imageCount: number; candidates: CandidateView[]; brandPrimary: string;
  audioUrls: Record<string, string | null>; tts: { configured: boolean; model: string };
}) {
  const router = useRouter();
  const [scenes, setScenes] = useState<EditedSceneT[]>(storyboard ? toEdit(storyboard.content) : []);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"" | "gen" | "save" | "bg">("");
  const [bg, setBg] = useState<BackgroundT | null>(storyboard?.content.background ?? null);
  const [bgError, setBgError] = useState<string | null>(null);
  const [cands, setCands] = useState<CandidateView[]>(candidates);

  // ---- Voix off (Phase 5) ----
  const [voice, setVoice] = useState<VoiceSettingsT>(storyboard?.content.voice ?? DEFAULT_VOICE);
  const [audio, setAudio] = useState<Record<string, SceneAudioT | null>>(
    Object.fromEntries((storyboard?.content.scenes ?? []).map((s) => [s.id, s.audio ?? null])));
  const [urls, setUrls] = useState<Record<string, string | null>>(audioUrls);
  const [voiceBusy, setVoiceBusy] = useState<string>("");
  const [forceAll, setForceAll] = useState(false);
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [toolMsg, setToolMsg] = useState<{ ok?: string; err?: string } | null>(null);

  // « Raccourcir les textes » : Gemini propose, l'utilisateur voit l'avant/après puis applique.
  async function shorten() {
    setVoiceBusy("shorten"); setToolMsg(null); setProposals(null);
    const r = await fetch(`/api/projects/${projectId}/shorten`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenes: scenes.map((s) => ({ id: s.id, narration: s.narration, durationSec: Number(s.durationSec) || 2, assetId: s.assetId })) }),
    });
    const j = await r.json().catch(() => ({}));
    setVoiceBusy("");
    if (!r.ok) { setToolMsg({ err: j.error ?? "Échec du raccourcissement." }); return; }
    if (!j.proposals.length) { setToolMsg({ ok: "Tous les textes tiennent déjà dans leur budget de mots." }); return; }
    setProposals(j.proposals);
  }
  function applyProposals() {
    if (!proposals) return;
    setScenes((l) => l.map((s) => { const p = proposals.find((x) => x.id === s.id); return p ? { ...s, narration: p.after } : s; }));
    setDirty(true); setProposals(null);
    setToolMsg({ ok: "Textes raccourcis. Enregistrez, validez, puis générez la voix des scènes modifiées." });
  }

  // « Proposer des marqueurs » : Gemini choisit parmi les éléments détectés, calés sur les mots de la voix.
  async function proposeSteps() {
    setVoiceBusy("steps"); setToolMsg(null);
    const r = await fetch(`/api/projects/${projectId}/steps`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenes: scenes.map((s) => ({ id: s.id, narration: s.narration, assetId: s.assetId,
        audio: audio[s.id] ? { text: audio[s.id]!.text, subtitles: audio[s.id]!.subtitles } : null })) }),
    });
    const j = await r.json().catch(() => ({}));
    setVoiceBusy("");
    if (!r.ok) { setToolMsg({ err: j.error ?? "Échec de la proposition de marqueurs." }); return; }
    const byScene = new Map<string, EditedSceneT["steps"]>((j.proposals ?? []).map((p: { id: string; steps: EditedSceneT["steps"] }) =>
      [p.id, p.steps.map((st) => ({ elementIndex: st.elementIndex, startRatio: st.startRatio, style: st.style, text: st.text }))]));
    const n = [...byScene.values()].reduce((t, l) => t + l.length, 0);
    setScenes((l) => l.map((s) => (byScene.has(s.id) ? { ...s, steps: byScene.get(s.id)! } : s)));
    setDirty(true);
    setToolMsg({ ok: `${n} marqueur(s) proposé(s) sur ${byScene.size} scène(s). Vérifiez-les, puis enregistrez et validez.`
      + (j.warnings?.length ? ` ${j.warnings.length} marqueur(s) écarté(s) : ${j.warnings.join(" ")}` : "") });
  }

  // « Ajuster les durées sur la voix » : durée de scène = durée réelle de la voix + 0,5 s.
  function fitDurations() {
    let changed = 0;
    const next = scenes.map((s) => {
      const a = audio[s.id];
      if (!a || a.defect || a.text !== s.narration.trim()) return s;
      changed++;
      return { ...s, durationSec: Math.min(30, Math.max(2, Math.round((a.durationSec + 0.5) * 10) / 10)) };
    });
    setScenes(next); setDirty(true);
    const tot = Math.round(next.reduce((t, s) => t + Number(s.durationSec), 0) * 10) / 10;
    setToolMsg(tot > target
      ? { err: `${changed} scène(s) ajustée(s). Total ${tot} s : dépasse la durée demandée (${target} s) de ${(tot - target).toFixed(1)} s. Raccourcissez des textes ou augmentez la durée du projet.` }
      : { ok: `${changed} scène(s) ajustée(s). Total ${tot} s sur ${target} s demandées. Pensez à enregistrer.` });
  } // "all" ou id de scène
  const [voiceMsg, setVoiceMsg] = useState<{ ok?: string; err?: string } | null>(null);
  const defective = Object.values(audio).filter((a) => a?.defect).length;
  const issues = durationIssues(scenes.map((s) => ({ ...s, durationSec: Number(s.durationSec) || 0, audio: audio[s.id] })), target);

  async function generateVoice(sceneId?: string) {
    if (!storyboard) return;
    if (dirty) { setVoiceMsg({ err: "Enregistrez et validez d'abord vos modifications." }); return; }
    setVoiceBusy(sceneId ?? "all"); setVoiceMsg(null);
    const r = await fetch(`/api/projects/${projectId}/voice`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storyboardId: storyboard.id, sceneId, force: !sceneId && forceAll, settings: voice }),
    });
    const j = await r.json().catch(() => ({}));
    setVoiceBusy("");
    if (!r.ok) { setVoiceMsg({ err: j.error ?? "Échec de la génération de la voix." }); return; }
    setAudio((a) => ({ ...a, ...j.audio }));
    setUrls((u) => ({ ...u, ...j.urls }));
    setVoiceMsg({ ok: j.note ?? `Voix générée pour ${j.generated} scène(s).`, err: j.errors?.length ? j.errors.join("\n") : undefined });
  }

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
      caption: "", narration: "", animation: "zoom-in", transition: "fade", elementIndex: null, features: [], steps: [], layout: "auto",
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

          <div className="card">
            <h3 style={{ margin: "0 0 4px" }}>Voix off</h3>
            {!tts.configured
              ? <p className="err">Voix off non configurée : clé GEMINI_API_KEY absente côté serveur. Aucune voix ne peut être générée.</p>
              : <p className="mut" style={{ margin: 0 }}>Synthèse vocale Gemini ({tts.model}). Lit le texte « voix off » de chaque scène.</p>}
            <div className="two">
              <div>
                <label>Voix</label>
                <select value={voice.voice} onChange={(e) => setVoice({ ...voice, voice: e.target.value })}>
                  {VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
              </div>
              <div>
                <label>Ton</label>
                <select value={voice.tone} onChange={(e) => setVoice({ ...voice, tone: e.target.value as VoiceSettingsT["tone"] })}>
                  {Object.keys(TONES).map((t) => <option key={t} value={t}>{t === "pedagogique" ? "pédagogique" : t}</option>)}
                </select>
              </div>
            </div>
            <label>Vitesse de lecture</label>
            <select value={String(voice.speed)} onChange={(e) => setVoice({ ...voice, speed: Number(e.target.value) as VoiceSettingsT["speed"] })}>
              {Object.entries(SPEEDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <label className="check"><input type="checkbox" checked={forceAll} onChange={(e) => setForceAll(e.target.checked)} />
              Régénérer aussi les scènes qui ont déjà une voix</label>
            {!storyboard.validated && <p className="err">Validez le storyboard (bouton vert en bas) avant de générer la voix.</p>}
            <button className="btn" type="button" disabled={!tts.configured || !!voiceBusy || !!busy || !storyboard.validated || dirty} onClick={() => generateVoice()}>
              {voiceBusy === "all" ? "Génération de la voix… (environ 20 s par scène)" : "🎙 Générer la voix"}
            </button>
            {defective > 0 && <>
              <p className="err">⚠ {defective} voix défectueuse(s) (consigne lue à voix haute) : à régénérer.</p>
              <button className="btn" type="button" disabled={!tts.configured || !!voiceBusy || !!busy || !storyboard.validated || dirty} onClick={() => generateVoice()}>
                {voiceBusy === "all" ? "Régénération… (environ 20 s par scène)" : "↻ Régénérer toutes les voix défectueuses"}</button>
            </>}
            {voiceMsg?.ok && <p className="okm" role="status">{voiceMsg.ok}</p>}
            {voiceMsg?.err && <p className="err" style={{ whiteSpace: "pre-line" }}>{voiceMsg.err}</p>}
            {issues.total && <p className="err">⚠ {issues.total}</p>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              <button type="button" className="btn ghost" disabled={!geminiConfigured || !!voiceBusy || !!busy} onClick={shorten}>
                {voiceBusy === "shorten" ? "Raccourcissement…" : "✂ Raccourcir les textes"}</button>
              <button type="button" className="btn ghost" disabled={!!voiceBusy || !!busy} onClick={fitDurations}>⏱ Ajuster les durées sur la voix</button>
              <button type="button" className="btn ghost" disabled={!geminiConfigured || !!voiceBusy || !!busy} onClick={proposeSteps}>
                {voiceBusy === "steps" ? "Placement des marqueurs…" : "✨ Proposer des marqueurs"}</button>
            </div>
            {toolMsg?.ok && <p className="okm">{toolMsg.ok}</p>}
            {toolMsg?.err && <p className="err">{toolMsg.err}</p>}
            {proposals && (
              <div className="card">
                <strong>Avant / après ({proposals.length} texte(s))</strong>
                {proposals.map((p) => (
                  <div key={p.id} style={{ marginTop: 10 }}>
                    <div className="mut">Scène {scenes.findIndex((s) => s.id === p.id) + 1} · {p.words} mots / budget {p.budget}{p.fits ? "" : " ⚠ encore trop long"}</div>
                    <div style={{ textDecoration: "line-through", opacity: .6 }}>{p.before}</div>
                    <div>{p.after}</div>
                  </div>
                ))}
                <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                  <button type="button" className="btn" style={{ marginTop: 0 }} onClick={applyProposals}>Appliquer</button>
                  <button type="button" className="btn ghost" onClick={() => setProposals(null)}>Annuler</button>
                </div>
              </div>
            )}
          </div>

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
                    {el && !s.steps.length && <div className="hl" style={{ left: `${el.x * 100}%`, top: `${el.y * 100}%`, width: `${el.w * 100}%`, height: `${el.h * 100}%` }} />}
                    {s.steps.map((st, k) => { const e2 = scr.elements[st.elementIndex]; return e2 ? (
                      <span key={k} className="step-dot" style={{ left: `${(e2.x + e2.w / 2) * 100}%`, top: `${(e2.y + e2.h / 2) * 100}%` }}>{k + 1}</span>) : null; })}
                  </div>
                )}

                <label>Écran</label>
                <select value={s.assetId} onChange={(e) => update(i, { assetId: e.target.value, elementIndex: null, features: [], steps: [] })}>
                  {screens.map((o) => <option key={o.assetId} value={o.assetId}>{o.name} ({o.filename})</option>)}
                </select>

                <label>Durée (secondes, 2 à 20)</label>
                <input type="number" inputMode="decimal" min={2} max={20} step={0.5} value={s.durationSec}
                  onChange={(e) => update(i, { durationSec: e.target.value === "" ? 0 : Number(e.target.value) })} />

                <label>Titre affiché</label>
                <input maxLength={80} value={s.title} onChange={(e) => update(i, { title: e.target.value })} />

                <label>Sous-titre</label>
                <input maxLength={160} value={s.caption} onChange={(e) => update(i, { caption: e.target.value })} />

                <label>Texte de la voix off <span className={countWords(s.narration) > wordBudget(Number(s.durationSec) || 0) ? "err" : "mut"}>
                  ({countWords(s.narration)} mots / budget {wordBudget(Number(s.durationSec) || 0)})</span></label>
                <textarea maxLength={600} value={s.narration} onChange={(e) => update(i, { narration: e.target.value })} />

                <label>Mise en évidence</label>
                <select value={s.elementIndex ?? -1} onChange={(e) => update(i, { elementIndex: Number(e.target.value) < 0 ? null : Number(e.target.value) })}>
                  <option value={-1}>Aucune</option>
                  {scr?.elements.map((o) => <option key={o.index} value={o.index}>{o.label} ({o.type})</option>)}
                </select>

                <label>Côté du téléphone dans la vidéo</label>
                <select value={s.layout} onChange={(e) => update(i, { layout: e.target.value as EditedSceneT["layout"] })}>
                  <option value="auto">Automatique (alternance : {i % 2 === 0 ? "à droite" : "à gauche"})</option>
                  <option value="right">Téléphone à droite, titre à gauche</option>
                  <option value="left">Téléphone à gauche, titre à droite</option>
                  <option value="center">Téléphone au centre</option>
                </select>

                <StepsEditor steps={s.steps} screen={scr} narration={s.narration} onChange={(steps) => update(i, { steps })} />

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
                <div className="voice-box">
                  <strong>Voix off</strong>
                  {audio[s.id] ? (
                    <>
                      {urls[s.id] && <audio controls preload="none" src={urls[s.id]!} style={{ width: "100%", marginTop: 8 }} />}
                      <div className="mut">Durée réelle : {audio[s.id]!.durationSec.toFixed(1)} s · voix {audio[s.id]!.voice}
                        {audio[s.id]!.wordsPerSec ? ` · ${audio[s.id]!.wordsPerSec} mots/s` : ""}{audio[s.id]!.tempo && audio[s.id]!.tempo! > 1 ? ` · accélérée ×${audio[s.id]!.tempo}` : ""}</div>
                      {audio[s.id]!.defect && <p className="err">⚠ À régénérer : {audio[s.id]!.defect}</p>}
                      {audio[s.id]!.verified && <div className="mut">✓ Vérifiée par transcription : aucun mot en trop</div>}
                      {audio[s.id]!.text !== s.narration.trim() && <p className="err">Le texte a changé depuis la génération : régénérez cette scène.</p>}
                      {issues.perScene[i] && <p className="err">⚠ {issues.perScene[i]}</p>}
                      <details><summary className="mut" style={{ cursor: "pointer" }}>Sous-titres ({audio[s.id]!.subtitles.length})</summary>
                        <ul className="mut" style={{ paddingLeft: 18 }}>{audio[s.id]!.subtitles.map((c, k) =>
                          <li key={k}>{c.start.toFixed(1)}–{c.end.toFixed(1)} s : {c.text}</li>)}</ul>
                      </details>
                    </>
                  ) : <div className="mut">{s.narration.trim() ? "Pas encore générée." : "Aucun texte de voix off."}</div>}
                  {s.narration.trim() && (
                    <button type="button" className="btn ghost" style={{ marginTop: 8 }}
                      disabled={!tts.configured || !!voiceBusy || !storyboard.validated || dirty} onClick={() => generateVoice(s.id)}>
                      {voiceBusy === s.id ? "Génération…" : audio[s.id] ? "↻ Régénérer cette scène" : "🎙 Générer cette scène"}
                    </button>
                  )}
                </div>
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
