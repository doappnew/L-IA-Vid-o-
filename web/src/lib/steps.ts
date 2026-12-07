import { z } from "zod";

// Marqueurs de démonstration : jusqu'à 4 par scène, chacun posé sur un élément DÉTECTÉ
// par l'analyse de la capture et déclenché au moment où la voix en parle.
export const STEP_STYLES = ["pulse", "arrow", "badge", "tap"] as const;
export const STEP_LABELS: Record<(typeof STEP_STYLES)[number], string> = {
  pulse: "Cercle qui pulse", arrow: "Flèche", badge: "Pastille numérotée", tap: "Geste de toucher",
};
export const MAX_STEPS = 4;
export const STEP_TEXT_MAX = 40;

/** Ce que l'éditeur ou l'IA fournissent : un numéro d'élément, jamais de coordonnées. */
export const StepInput = z.object({
  elementIndex: z.number().int(),
  startRatio: z.number().min(0, "Moment du marqueur entre 0 et 1.").max(1, "Moment du marqueur entre 0 et 1."),
  style: z.enum(STEP_STYLES),
  text: z.string().trim().max(STEP_TEXT_MAX, `Texte du marqueur : ${STEP_TEXT_MAX} caractères maximum.`).default(""),
});
export type StepInputT = z.infer<typeof StepInput>;

/** Marqueur enregistré : la zone est recopiée depuis l'analyse (côté serveur). */
export const Step = StepInput.extend({
  elementIndex: z.number().int().min(0),
  label: z.string(),
  x: z.number().min(0).max(1), y: z.number().min(0).max(1),
  w: z.number().min(0).max(1), h: z.number().min(0).max(1),
});
export type StepT = z.infer<typeof Step>;

type El = { label: string; x: number; y: number; w: number; h: number };

/** Schéma propre à un écran : un elementIndex absent de l'analyse est refusé. */
export function stepsSchemaFor(elements: El[], screenName: string) {
  const n = elements.length;
  return z.array(StepInput.superRefine((s, ctx) => {
    if (s.elementIndex < 0 || s.elementIndex >= n)
      ctx.addIssue({ code: "custom", path: ["elementIndex"], message: `Marqueur : l'élément n°${s.elementIndex} n'existe pas dans l'analyse de « ${screenName} ».` });
  })).max(MAX_STEPS, `${MAX_STEPS} marqueurs maximum par scène.`);
}

/** Valide puis complète les marqueurs avec la zone de l'élément détecté, triés dans l'ordre de la voix. */
export function resolveSteps(elements: El[], screenName: string, input: unknown): StepT[] {
  const r = stepsSchemaFor(elements, screenName).safeParse(input ?? []);
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join(" "));
  return r.data
    .map((s) => { const e = elements[s.elementIndex]; return { ...s, label: e.label, x: e.x, y: e.y, w: e.w, h: e.h }; })
    .sort((a, b) => a.startRatio - b.startRatio);
}

// ---------- Synchronisation avec la voix ----------
const norm = (w: string) => w.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "");

/** Mots de la narration avec leur position (caractère de début). */
export function narrationWords(text: string): { word: string; pos: number }[] {
  const out: { word: string; pos: number }[] = [];
  const re = /\S+/g; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ word: m[0], pos: m.index });
  return out;
}

/** Moment (0 à 1, position dans le texte lu) où la narration prononce `phrase` ; null si elle n'y figure pas. */
export function phraseRatio(narration: string, phrase: string): number | null {
  const text = narration.trim();
  const words = narrationWords(text), target = phrase.trim().split(/\s+/).map(norm).filter(Boolean);
  if (!target.length || !text.length) return null;
  const keys = words.map((w) => norm(w.word));
  for (let i = 0; i + target.length <= keys.length; i++)
    if (target.every((t, k) => keys[i + k] === t)) return Math.round((words[i].pos / text.length) * 1000) / 1000;
  return null;
}

/** Ratio du mot n° i (pour le choix « au mot … » dans l'éditeur). */
export const wordRatio = (narration: string, i: number) => {
  const text = narration.trim(), w = narrationWords(text)[i];
  return w && text.length ? Math.round((w.pos / text.length) * 1000) / 1000 : 0;
};
/** Index du mot prononcé au ratio donné. */
export const wordAt = (narration: string, ratio: number) => {
  const text = narration.trim(), words = narrationWords(text);
  let idx = 0; words.forEach((w, i) => { if (w.pos / Math.max(1, text.length) <= ratio + 1e-9) idx = i; });
  return idx;
};

type Cue = { start: number; end: number; text: string };
/**
 * Seconde où le marqueur apparaît. Avec une voix à jour : position recherchée dans les sous-titres
 * synchronisés sur la durée réelle de l'audio ; sinon proportion de la durée de la scène.
 */
export function stepStartSec(ratio: number, narration: string, sceneSec: number, audio?: { durationSec: number; subtitles: Cue[]; text: string } | null): number {
  const text = narration.trim();
  if (audio && audio.text === text && audio.subtitles.length) {
    const charPos = ratio * text.length;
    let consumed = 0;
    for (const c of audio.subtitles) {
      const start = text.indexOf(c.text, consumed);
      const from = start < 0 ? consumed : start, to = from + c.text.length;
      if (charPos < to || c === audio.subtitles[audio.subtitles.length - 1]) {
        const k = Math.min(1, Math.max(0, (charPos - from) / Math.max(1, c.text.length)));
        return Math.round((c.start + k * (c.end - c.start)) * 100) / 100;
      }
      consumed = to;
    }
  }
  return Math.round(Math.min(ratio, 0.95) * sceneSec * 100) / 100;
}
