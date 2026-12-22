// Bibliothèques intégrées : musiques ORIGINALES libres de droits (scripts/music-library.mjs)
// et décors du studio créateur (chaque identifiant = web/public/decors/<id>.jpg et <id>-mini.webp).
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
  // Images fournies par l'éditeur du site (Done Web), agrandies.
  { id: "plateau-tele", title: "Plateau télé" },
  { id: "studio-ambre", title: "Studio ambre" },
  { id: "podcast-fauteuils", title: "Podcast fauteuils" },
  { id: "studio-rouge-bleu", title: "Studio rouge et bleu" },
  { id: "studio-rose", title: "Studio rose" },
  { id: "salon-neon-rouge", title: "Salon néon rouge" },
  { id: "bureau-violet", title: "Bureau violet" },
  { id: "bureau-neon", title: "Bureau néon" },
  { id: "plateau-info", title: "Plateau info" },
  { id: "studio-enceintes", title: "Studio enceintes" },
  { id: "studio-photo", title: "Studio photo" },
  { id: "podium-noir", title: "Podium noir" },
  { id: "salon-clair", title: "Salon clair" },
  { id: "salon-sombre", title: "Salon sombre" },
  { id: "chambre-bleue", title: "Chambre bleue" },
  { id: "bureau-bois-bleu", title: "Bureau bois bleu" },
  { id: "bois-lampes", title: "Bois et lampes" },
  { id: "ecran-gris", title: "Écran gris" },
  { id: "mur-fleuri", title: "Mur fleuri" },
  // Décors originaux générés par scripts/creator-backgrounds.mjs.
  { id: "bureau-bleu", title: "Bureau bleu" },
  { id: "coucher-soleil", title: "Coucher de soleil" },
  { id: "studio-sombre", title: "Studio sombre" },
  { id: "pastel", title: "Pastel doux" },
  { id: "nature", title: "Vert nature" },
  { id: "neon", title: "Néon" },
] as const;
export const DECOR_IDS = [
  "plateau-tele", "studio-ambre", "podcast-fauteuils", "studio-rouge-bleu", "studio-rose", "salon-neon-rouge", "bureau-violet", "bureau-neon", "plateau-info", "studio-enceintes", "studio-photo", "podium-noir", "salon-clair", "salon-sombre", "chambre-bleue", "bureau-bois-bleu", "bois-lampes", "ecran-gris", "mur-fleuri",
  "bureau-bleu", "coucher-soleil", "studio-sombre", "pastel", "nature", "neon"] as const;
export const decorThumb = (id: string) => `/decors/${id}-mini.webp`;
export const decorImage = (id: string) => `/decors/${id}.jpg`;
