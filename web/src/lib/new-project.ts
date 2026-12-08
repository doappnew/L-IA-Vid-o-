import { z } from "zod";
import { DURATIONS } from "./pace";
import { StudioChoice } from "./studios";

/** Formulaire « Nouveau projet ». */
export const Form = z.object({
  studio: StudioChoice,
  name: z.string().trim().min(1, "Donnez un nom au projet").max(120),
  description: z.string().trim().max(2000),
  objective: z.string().trim().max(500),
  prompt: z.string().trim().max(4000),
  duration_sec: z.number().refine((d) => (DURATIONS as readonly number[]).includes(d), "Durée invalide"),
  language: z.enum(["fr", "en", "es", "pt", "ar"]),
  style: z.enum(["corporate-premium", "tech-moderne", "minimaliste", "elegant-international", "publicite", "tutoriel"]),
  brand_primary: z.string().regex(/^#[0-9a-f]{6}$/i, "Couleur de marque invalide").nullable(),
  brand_secondary: z.string().regex(/^#[0-9a-f]{6}$/i, "Couleur de marque invalide").nullable(),
});
