import { NextResponse } from "next/server";
import { z } from "zod";
import { takeQuota } from "@/lib/account";
import { loadStudioProject } from "@/lib/studio-access";
import { geminiConfigured, QuotaError } from "@/lib/gemini";
import { suggestPlaces } from "@/lib/place-ai";

export const maxDuration = 120;
const Jpeg = z.string().max(700_000).regex(/^\/9j\/[A-Za-z0-9+/=]+$/); // JPEG en base64, réduit par le navigateur
const Body = z.object({ person: Jpeg, decor: Jpeg });

/** L'IA propose des places dans le décor (proposition, non enregistrée). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = await loadStudioProject(id, ["creator"]);
  if ("error" in l) return l.error;
  if (!geminiConfigured()) return NextResponse.json({ error: "L'aide au placement n'est pas configurée sur le serveur." }, { status: 503 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Images invalides." }, { status: 400 });
  const limit = await takeQuota(l.sb, "ai", id);
  if (limit) return limit;
  try { return NextResponse.json(await suggestPlaces(body.data.person, body.data.decor)); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Placement impossible." }, { status: e instanceof QuotaError ? 429 : 502 }); }
}
