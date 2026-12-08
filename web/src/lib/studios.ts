import { z } from "zod";

/** Les 6 studios. Mêmes identifiants que la contrainte SQL projects_studio_check. */
export const STUDIO_IDS = ["demo", "app_ad", "creator", "product_ad", "birthday", "music_clip"] as const;
export type StudioId = (typeof STUDIO_IDS)[number];
export const FORMATS = ["16:9", "9:16", "1:1"] as const;
export type Format = (typeof FORMATS)[number];

export type Studio = {
  id: StudioId; label: string; description: string;
  /** true seulement quand le studio fonctionne de bout en bout. */
  available: boolean;
  /** Réservé aux administrateurs (tant que l'abonnement et les quotas n'existent pas). */
  adminOnly: boolean;
  format: Format;
  formats: readonly Format[];
};

export const STUDIOS: readonly Studio[] = [
  { id: "demo", label: "Démo d'application", description: "Vidéo de démonstration à partir de captures d'écran.", available: true, adminOnly: false, format: "16:9", formats: ["16:9"] },
  { id: "creator", label: "Vidéo créateur", description: "Remplace l'arrière-plan d'une vidéo où vous parlez, avec votre son et votre voix d'origine.", available: true, adminOnly: true, format: "9:16", formats: ["9:16", "16:9", "1:1"] },
  { id: "product_ad", label: "Publicité produit", description: "Publicité à partir de photos et vidéos d'un produit : scénario, narration et textes animés.", available: true, adminOnly: true, format: "9:16", formats: ["9:16", "16:9", "1:1"] },
  { id: "app_ad", label: "Publicité application", description: "Publicité à partir de captures d'une application, avec accroche et appel à l'action.", available: true, adminOnly: true, format: "9:16", formats: ["9:16", "16:9"] },
  { id: "birthday", label: "Anniversaire", description: "Montage de photos et vidéos avec nom, message, musique et transitions.", available: true, adminOnly: true, format: "16:9", formats: ["9:16", "16:9", "1:1"] },
  { id: "music_clip", label: "Clip musical", description: "Montage synchronisé sur une musique importée.", available: true, adminOnly: true, format: "9:16", formats: ["9:16", "16:9", "1:1"] },
];

export const DEFAULT_STUDIO: StudioId = "demo";
export const SOON_LABEL = "Bientôt disponible";

export const studioOf = (id: string | null | undefined): Studio =>
  STUDIOS.find((s) => s.id === id) ?? STUDIOS.find((s) => s.id === DEFAULT_STUDIO)!;

/** Studio utilisable par cette personne : disponible, et administrateur si le studio leur est réservé. */
export const openTo = (s: Studio, isAdmin: boolean) => s.available && (!s.adminOnly || isAdmin);
/** Studio visible comme « Bientôt » pour cette personne. */
export const soonFor = (s: Studio, isAdmin: boolean) => !openTo(s, isAdmin);

/** Accepte seulement un studio disponible (les « bientôt disponible » sont refusés). */
export const StudioChoice = z.enum(STUDIO_IDS).refine((id) => studioOf(id).available, "Ce studio sera bientôt disponible.");
