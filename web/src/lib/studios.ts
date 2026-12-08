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
  format: Format;
};

export const STUDIOS: readonly Studio[] = [
  { id: "demo", label: "Démo d'application", description: "Vidéo de démonstration à partir de captures d'écran.", available: true, format: "16:9" },
  { id: "creator", label: "Vidéo créateur", description: "Remplace l'arrière-plan d'une vidéo où vous parlez, avec votre son et votre voix d'origine.", available: false, format: "16:9" },
  { id: "product_ad", label: "Publicité produit", description: "Publicité à partir de photos et vidéos d'un produit : scénario, narration et textes animés.", available: false, format: "16:9" },
  { id: "app_ad", label: "Publicité application", description: "Publicité à partir de captures d'une application, avec accroche et appel à l'action.", available: false, format: "16:9" },
  { id: "birthday", label: "Anniversaire", description: "Montage de photos et vidéos avec nom, message, musique et transitions.", available: false, format: "16:9" },
  { id: "music_clip", label: "Clip musical", description: "Montage synchronisé sur une musique importée.", available: false, format: "16:9" },
];

export const DEFAULT_STUDIO: StudioId = "demo";
export const SOON_LABEL = "Bientôt disponible";

export const studioOf = (id: string | null | undefined): Studio =>
  STUDIOS.find((s) => s.id === id) ?? STUDIOS.find((s) => s.id === DEFAULT_STUDIO)!;

/** Accepte seulement un studio disponible (les « bientôt disponible » sont refusés). */
export const StudioChoice = z.enum(STUDIO_IDS).refine((id) => studioOf(id).available, "Ce studio sera bientôt disponible.");
