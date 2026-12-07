// Sous-titres : découpe le texte exact de la narration et répartit la durée RÉELLE
// de l'audio au prorata du nombre de caractères. Aucun mot n'est ajouté ni retiré.
export type Cue = { start: number; end: number; text: string };

const MAX_CHARS = 84; // environ 2 lignes de 42 caractères

/** Coupe en phrases, puis découpe les phrases trop longues aux espaces. */
export function splitText(text: string, max = MAX_CHARS): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && next.length > max) { chunks.push(cur); cur = w; continue; }
    cur = next;
    if (/[.!?…;:]$/.test(w) && cur.length >= 20) { chunks.push(cur); cur = ""; }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

export function buildCues(text: string, durationSec: number): Cue[] {
  const parts = splitText(text);
  const total = parts.reduce((s, p) => s + p.length, 0);
  if (!total || durationSec <= 0) return [];
  let t = 0;
  return parts.map((p, i) => {
    const start = t;
    t = i === parts.length - 1 ? durationSec : t + (durationSec * p.length) / total;
    return { start: Math.round(start * 100) / 100, end: Math.round(t * 100) / 100, text: p };
  });
}
