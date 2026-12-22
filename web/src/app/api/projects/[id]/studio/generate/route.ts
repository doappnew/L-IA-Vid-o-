import { NextResponse } from "next/server";
import { takeQuota } from "@/lib/account";
import { z } from "zod";
import { loadStudioProject, loadAssets } from "@/lib/studio-access";
import { geminiConfigured, QuotaError } from "@/lib/gemini";
import { ScreenAnalysis } from "@/lib/analysis";
import { generateAdScript } from "@/lib/ad-script";
import { analyzeProduct, type ProductMedia } from "@/lib/product-analysis";
import { sniffMime } from "@/lib/files";

export const maxDuration = 300;
const ProductInput = z.object({
  productName: z.string().trim().min(1, "Nom du produit manquant.").max(60),
  features: z.array(z.string().trim().max(120)).max(12).default([]),
  price: z.string().trim().max(30).default(""),
  audience: z.string().trim().max(160).default(""),
  assetIds: z.array(z.string().uuid()).max(12).default([]),
});

/** Proposition de l'IA (non enregistrée) : script de publicité d'application ou analyse produit. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = await loadStudioProject(id, ["app_ad", "product_ad"]);
  if ("error" in l) return l.error;
  if (!geminiConfigured()) return NextResponse.json({ error: "IA non configurée : GEMINI_API_KEY absente côté serveur (variable Render)." }, { status: 503 });
  const limit = await takeQuota(l.sb, "ai", id);
  if (limit) return limit;
  const assets = await loadAssets(l.sb, id);
  try {
    if (l.project.studio === "app_ad") {
      const screens = assets.filter((a) => a.kind === "image").flatMap((a) => {
        const r = ScreenAnalysis.safeParse(a.analysis);
        return r.success ? [{ assetId: a.id, name: r.data.screenName || a.filename, summary: r.data.summary, visibleTexts: r.data.visibleTexts, features: r.data.features, uiElements: r.data.uiElements }] : [];
      });
      if (!screens.length) return NextResponse.json({ error: "Aucune capture analysée : cliquez d'abord sur « Analyser les captures »." }, { status: 409 });
      const r = await generateAdScript({ name: l.project.name, description: l.project.description ?? "", objective: l.project.objective ?? "", prompt: l.project.prompt ?? "", language: l.project.language ?? "fr", screens });
      return NextResponse.json(r);
    }
    const body = ProductInput.safeParse(await req.json().catch(() => null));
    if (!body.success) return NextResponse.json({ error: body.error.issues[0].message }, { status: 400 });
    const chosen = (body.data.assetIds.length ? body.data.assetIds.map((x) => assets.find((a) => a.id === x)) : assets)
      .filter((a): a is NonNullable<typeof a> => Boolean(a) && (a!.kind === "image" || a!.kind === "video")).slice(0, 8);
    const media: ProductMedia[] = [];
    for (const a of chosen) {
      if (a.kind === "video") { media.push({ assetId: a.id, kind: "video", filename: a.filename }); continue; }
      const dl = await l.sb.storage.from("media").download(a.storage_path);
      if (dl.error || !dl.data) continue;
      const bytes = new Uint8Array(await dl.data.arrayBuffer());
      const mime = sniffMime(bytes);
      if (mime === "image/png" || mime === "image/jpeg") media.push({ assetId: a.id, kind: "image", filename: a.filename, bytes, mime });
    }
    const r = await analyzeProduct({ ...body.data, description: l.project.description ?? "", language: l.project.language ?? "fr", media });
    return NextResponse.json(r);
  } catch (e) {
    const status = e instanceof QuotaError ? 429 : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Échec de l'IA." }, { status });
  }
}
