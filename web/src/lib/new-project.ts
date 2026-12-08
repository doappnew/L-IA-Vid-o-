import { z } from "zod";
import { DURATIONS } from "./pace";
import { FORMATS } from "./studios";

/** Formulaire « Nouveau projet ». */
export const Form = z.object({
  studio: z.literal("demo", { error: "Ce formulaire sert au studio Démo." }),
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

/** Formulaire « Nouveau projet » des nouveaux studios (nom, format ; description et langue selon le studio). */
export const StudioForm = z.object({
  studio: z.enum(["app_ad", "creator", "product_ad", "birthday", "music_clip"]),
  name: z.string().trim().min(1, "Donnez un nom au projet").max(120),
  format: z.enum(FORMATS),
  description: z.string().trim().max(2000).default(""),
  language: z.enum(["fr", "en", "es", "pt", "ar"]).default("fr"),
}).transform((f) => ({ ...f, duration_sec: 30, style: "publicite" as const, objective: "", prompt: "" }));
