"use client";
// Parties communes aux deux éditeurs de publicité : couleurs et voix off.
import { useState } from "react";
import { VOICES, TONES, SPEEDS } from "@/lib/voice";

export function PaletteFields({ value, onChange }: { value: { bg1: string; bg2: string; text: string; accent: string }; onChange: (v: any) => void }) {
  const f = (k: keyof typeof value, label: string) => (
    <label className="color"><input type="color" value={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.value.toLowerCase() })} /> {label}</label>
  );
  return <div className="colors">{f("bg1", "Fond 1")}{f("bg2", "Fond 2")}{f("text", "Texte")}{f("accent", "Accent")}</div>;
}

/** Réglages et génération de la voix off (même moteur vérifié que le studio Démo). */
export function VoicePanel({ projectId, settings, onSettings, configured, beforeGenerate, onDone, hasNarration }: {
  projectId: string; settings: { voice: string; tone: string; speed: number }; onSettings: (v: any) => void; configured: boolean;
  beforeGenerate: () => Promise<boolean>; onDone: () => void; hasNarration: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  async function go(force: boolean) {
    setBusy(true); setMsg(null);
    if (!(await beforeGenerate())) { setBusy(false); setMsg({ type: "err", text: "Corrigez d'abord les erreurs d'enregistrement." }); return; }
    const r = await fetch(`/api/projects/${projectId}/studio/voice`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings, force }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg({ type: "err", text: j.error ?? "Échec de la voix off." }); return; }
    setMsg({ type: j.errors?.length ? "err" : "ok", text: j.note ?? `${j.generated} voix générée(s).${j.errors?.length ? "\n" + j.errors.join("\n") : ""}` });
    onDone();
  }
  return (
    <div className="card">
      <h2>Voix off</h2>
      {!configured && <p className="err">Voix off non configurée : GEMINI_API_KEY absente côté serveur.</p>}
      <div className="grid3">
        <label>Voix<select value={settings.voice} onChange={(e) => onSettings({ ...settings, voice: e.target.value })}>{VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select></label>
        <label>Ton<select value={settings.tone} onChange={(e) => onSettings({ ...settings, tone: e.target.value })}>{Object.keys(TONES).map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
        <label>Vitesse<select value={String(settings.speed)} onChange={(e) => onSettings({ ...settings, speed: Number(e.target.value) })}>{Object.entries(SPEEDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button type="button" className="btn" disabled={busy || !configured || !hasNarration} onClick={() => go(false)}>{busy ? "Génération… (jusqu'à 1 min par scène)" : "🎙 Générer la voix off"}</button>
        <button type="button" className="btn ghost" disabled={busy || !configured || !hasNarration} onClick={() => go(true)}>Tout régénérer</button>
      </div>
      {!hasNarration && <p className="mut">Écrivez au moins un texte de voix off dans les scènes.</p>}
      {msg && <p className={msg.type} style={{ whiteSpace: "pre-line" }}>{msg.text}</p>}
    </div>
  );
}
