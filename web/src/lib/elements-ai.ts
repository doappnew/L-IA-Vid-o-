// Liste des objets visibles dans la vidéo d'origine, proposée par l'IA : l'utilisateur coche ce qu'il veut garder.
// L'IA donne le nom et l'endroit ; le contour exact est ensuite fait dans le téléphone par le cadrage automatique.
import { z } from "zod";
import { geminiJSON } from "./gemini";

const N = z.number().min(0).max(1000); // repère habituel de Gemini : 0 à 1000
const Item = z.object({ label: z.string().trim().min(1).max(40), box: z.tuple([N, N, N, N]) }) // [haut, gauche, bas, droite]
  .refine(({ box: [t, l, b, r] }) => b - t > 8 && r - l > 8);
export type ElementT = { label: string; box: { l: number; t: number; r: number; b: number } };

/** Contrôle la réponse : éléments mal formés écartés, coordonnées ramenées entre 0 et 1, doublons retirés. */
export function parseElements(raw: unknown): ElementT[] {
  const list = z.object({ items: z.array(z.unknown()) }).safeParse(raw); if (!list.success) throw new Error("L'IA n'a pas donné de liste utilisable. Touchez les objets sur l'image.");
  const out: ElementT[] = [];
  for (const x of list.data.items) { const p = Item.safeParse(x); if (!p.success) continue; const [t, l, b, r] = p.data.box, n = out.filter((e) => e.label.replace(/ \d+$/, "") === p.data.label).length;
    if (out.length < 12) out.push({ label: n ? `${p.data.label} ${n + 1}` : p.data.label, box: { l: l / 1000, t: t / 1000, r: r / 1000, b: b / 1000 } }); }
  return out;
}
const SCHEMA = { type: "OBJECT", required: ["items"], properties: { items: { type: "ARRAY", items: { type: "OBJECT", required: ["label", "box"], properties: { label: { type: "STRING" }, box: { type: "ARRAY", items: { type: "NUMBER" } } } } } } };
const SYSTEM = `Tu dresses la liste des objets qu'une personne pourrait vouloir garder quand on change le décor de sa vidéo.
Liste seulement des objets réellement visibles, en commençant par les plus proches de la personne : table, bureau, chaise, ordinateur, téléphone, micro, gobelet, stylo, livre, sac, lampe…
N'inclus pas la personne principale (elle est toujours gardée), ni les murs, le sol, le plafond ou le ciel. Une autre personne visible peut être listée.
label : nom court en français, sans article (« Table », « Gobelet bleu »). box : [haut, gauche, bas, droite], de 0 à 1000, au plus près de l'objet. 12 éléments au maximum. N'invente rien.`;

export async function listElements(image: string): Promise<ElementT[]> {
  return parseElements(await geminiJSON({ system: SYSTEM, schema: SCHEMA, timeoutMs: 60_000, parts: [{ inline_data: { mime_type: "image/jpeg", data: image } }] }));
}
