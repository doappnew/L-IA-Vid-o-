import { z } from "zod";

// Résultat de l'agent Analyste pour une capture d'écran.
export const ScreenAnalysis = z.object({
  screenName: z.string(),
  summary: z.string(),
  visibleTexts: z.array(z.string()),
  uiElements: z.array(z.object({
    label: z.string(),
    type: z.string(),
    x: z.number().min(0).max(1), y: z.number().min(0).max(1),
    w: z.number().min(0).max(1), h: z.number().min(0).max(1),
  })),
  features: z.array(z.string()),
  ambiguities: z.array(z.string()),
});
export type ScreenAnalysisT = z.infer<typeof ScreenAnalysis>;

// Même structure, au format attendu par Gemini (responseSchema).
export const GEMINI_SCHEMA = {
  type: "object",
  properties: {
    screenName: { type: "string" },
    summary: { type: "string" },
    visibleTexts: { type: "array", items: { type: "string" } },
    uiElements: { type: "array", items: { type: "object", properties: {
      label: { type: "string" }, type: { type: "string" },
      x: { type: "number" }, y: { type: "number" }, w: { type: "number" }, h: { type: "number" },
    }, required: ["label", "type", "x", "y", "w", "h"] } },
    features: { type: "array", items: { type: "string" } },
    ambiguities: { type: "array", items: { type: "string" } },
  },
  required: ["screenName", "summary", "visibleTexts", "uiElements", "features", "ambiguities"],
} as const;
