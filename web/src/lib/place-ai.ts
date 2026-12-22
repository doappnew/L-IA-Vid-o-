// Proposition de placement par l'IA : elle regarde une image de la vidéo et le décor, puis indique où la personne peut se tenir.
// Sortie contrôlée (zod) : une réponse incomplète ou hors limites est refusée, jamais appliquée telle quelle.
import { z } from "zod";
import { geminiJSON } from "./gemini";

const Frac = z.number().min(0).max(1);
export const PlaceAnswer = z.object({
  personPose: z.enum(["standing", "sitting", "lying", "bust", "unknown"]),
  places: z.array(z.object({
    label: z.string().trim().min(1).max(60), pose: z.enum(["standing", "sitting", "lying", "bust"]),
    x: Frac, y: Frac, h: z.number().min(0.05).max(1.2), advice: z.string().trim().max(220).default(""),
  })).max(5),
});
export type PlaceAnswerT = z.infer<typeof PlaceAnswer>;
const SCHEMA = { type: "OBJECT", required: ["personPose", "places"], properties: {
  personPose: { type: "STRING", enum: ["standing", "sitting", "lying", "bust", "unknown"] },
  places: { type: "ARRAY", items: { type: "OBJECT", required: ["label", "pose", "x", "y", "h", "advice"], properties: {
    label: { type: "STRING" }, pose: { type: "STRING", enum: ["standing", "sitting", "lying", "bust"] },
    x: { type: "NUMBER" }, y: { type: "NUMBER" }, h: { type: "NUMBER" }, advice: { type: "STRING" } } } } } };
const SYSTEM = `Tu aides à placer une personne filmée dans un nouveau décor. Image 1 : la personne. Image 2 : le décor.
1. personPose : la posture réelle de la personne (standing = debout en pied, sitting = assise, lying = couchée, bust = seul le haut du corps est visible).
2. places : 1 à 4 endroits réalistes de l'image 2 (chaise, fauteuil, canapé, lit, espace libre au sol, premier plan), le meilleur d'abord, en commençant par ceux qui conviennent à la posture réelle.
Coordonnées en fractions de l'image 2 (0 à 1, origine en haut à gauche) : x = centre du corps ; y = point le plus bas du corps (pieds posés au sol, ou surface du lit pour une personne couchée) ;
h = hauteur apparente de la personne à cet endroit, en respectant l'échelle des meubles et la perspective (pour « lying », épaisseur du corps vue de côté).
N'invente aucun meuble absent. label : très court, en français. advice : une phrase simple en français ; si la posture réelle ne convient pas à la place, dis comment se filmer.`;

export async function suggestPlaces(person: string, decor: string): Promise<PlaceAnswerT> {
  const img = (data: string) => ({ inline_data: { mime_type: "image/jpeg", data } });
  const raw = await geminiJSON({ system: SYSTEM, schema: SCHEMA, timeoutMs: 60_000, parts: [{ text: "Image 1, la personne :" }, img(person), { text: "Image 2, le décor :" }, img(decor)] });
  const p = PlaceAnswer.safeParse(raw);
  if (!p.success) throw new Error("L'IA n'a pas donné de placement utilisable. Réessayez, ou placez la personne à la main.");
  return p.data;
}
