// Bibliothèques intégrées : musiques ORIGINALES libres de droits (scripts/music-library.mjs)
// et décors ORIGINAUX du studio créateur (scripts/creator-backgrounds.mjs). Aucun fichier externe.
export const MUSIC = [
  { id: "elan", title: "Élan", mood: "dynamique", bpm: 118, durationSec: 40.68 },
  { id: "douceur", title: "Douceur", mood: "calme", bpm: 84, durationSec: 40 },
  { id: "fete", title: "Fête", mood: "festive", bpm: 126, durationSec: 41.9 },
  { id: "prestige", title: "Prestige", mood: "élégante", bpm: 92, durationSec: 39.13 },
] as const;
export const MUSIC_IDS = ["elan", "douceur", "fete", "prestige"] as const;
export type MusicId = (typeof MUSIC_IDS)[number];
export const musicUrl = (id: string) => `/music/${id}.mp3`;

export const DECORS = [
  { id: "bureau-bleu", title: "Bureau bleu" },
  { id: "coucher-soleil", title: "Coucher de soleil" },
  { id: "studio-sombre", title: "Studio sombre" },
  { id: "pastel", title: "Pastel doux" },
  { id: "nature", title: "Vert nature" },
  { id: "neon", title: "Néon" },
] as const;
export const DECOR_IDS = ["bureau-bleu", "coucher-soleil", "studio-sombre", "pastel", "nature", "neon"] as const;
export const decorThumb = (id: string) => `/decors/${id}-mini.webp`;
