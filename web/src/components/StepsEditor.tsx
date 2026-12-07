"use client";
import { STEP_LABELS, STEP_STYLES, MAX_STEPS, STEP_TEXT_MAX, narrationWords, wordAt, wordRatio, type StepInputT } from "@/lib/steps";
import type { ScreenOption } from "./StoryboardEditor";

/** Liste des marqueurs d'une scène : chacun pointe un élément détecté et démarre sur un mot de la voix off. */
export function StepsEditor({ steps, screen, narration, onChange }: {
  steps: StepInputT[]; screen: ScreenOption | undefined; narration: string; onChange: (s: StepInputT[]) => void;
}) {
  const els = screen?.elements ?? [];
  const words = narrationWords(narration.trim());
  const set = (i: number, patch: Partial<StepInputT>) => onChange(steps.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const add = () => {
    if (!els.length) return;
    const used = new Set(steps.map((s) => s.elementIndex));
    const el = els.find((e) => !used.has(e.index)) ?? els[0];
    const last = steps.length ? steps[steps.length - 1].startRatio : 0;
    onChange([...steps, { elementIndex: el.index, startRatio: Math.min(1, last ? last + 0.15 : 0), style: "pulse", text: "" }]);
  };
  return (
    <div className="steps">
      <label>Marqueurs de démonstration ({steps.length}/{MAX_STEPS})</label>
      {!els.length && <p className="mut">Aucun élément détecté sur cette capture : pas de marqueur possible.</p>}
      {steps.map((s, i) => {
        const missing = !els.some((e) => e.index === s.elementIndex);
        return (
          <div key={i} className="step">
            <div className="row">
              <strong>{i + 1}.</strong>
              <button type="button" className="btn ghost" aria-label={`Supprimer le marqueur ${i + 1}`} onClick={() => onChange(steps.filter((_, k) => k !== i))}>✕</button>
            </div>
            {missing && <p className="err">Élément introuvable dans l'analyse : choisissez-en un autre.</p>}
            <div className="two">
              <div>
                <label>Élément</label>
                <select value={missing ? -1 : s.elementIndex} onChange={(e) => set(i, { elementIndex: Number(e.target.value) })}>
                  {missing && <option value={-1}>—</option>}
                  {els.map((o) => <option key={o.index} value={o.index}>{o.label} ({o.type})</option>)}
                </select>
              </div>
              <div>
                <label>Style</label>
                <select value={s.style} onChange={(e) => set(i, { style: e.target.value as StepInputT["style"] })}>
                  {STEP_STYLES.map((k) => <option key={k} value={k}>{STEP_LABELS[k]}</option>)}
                </select>
              </div>
            </div>
            <label>Apparaît sur le mot</label>
            {words.length ? (
              <select value={wordAt(narration, s.startRatio)} onChange={(e) => set(i, { startRatio: wordRatio(narration, Number(e.target.value)) })}>
                {words.map((w, k) => <option key={k} value={k}>{k + 1}. {w.word}</option>)}
              </select>
            ) : <p className="mut">Écrivez d'abord la voix off.</p>}
            <label>Texte court (facultatif)</label>
            <input maxLength={STEP_TEXT_MAX} value={s.text} placeholder="ex. Choisir un cours" onChange={(e) => set(i, { text: e.target.value })} />
          </div>
        );
      })}
      {steps.length < MAX_STEPS && els.length > 0 && (
        <button type="button" className="btn ghost" style={{ marginTop: 8 }} onClick={add}>+ Ajouter un marqueur</button>
      )}
    </div>
  );
}
