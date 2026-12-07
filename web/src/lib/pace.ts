// Durées de projet, budget de mots et débit de la voix off.
export const DURATIONS = [30, 60, 90, 120, 150, 180] as const;
export const durationLabel = (d: number) => d < 60 ? `${d} secondes` : `${Math.floor(d / 60)} min${d % 60 ? ` ${d % 60} s` : ""} (${d} s)`;
export const TARGET_WPS = 2.3; // mots par seconde visés
export const MIN_WPS = 2.0; // en dessous : l'audio est accéléré
export const MAX_TEMPO = 1.3;
export const countWords = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
/** Nombre maximal de mots d'une narration pour une scène de cette durée. */
export const wordBudget = (sceneSec: number) => Math.floor(sceneSec * TARGET_WPS);
