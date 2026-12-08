import { NextResponse } from "next/server";
import { z } from "zod";
import { loadStudioProject, saveDoc } from "@/lib/studio-access";

const Body = z.object({ doc: z.unknown(), validate: z.boolean().default(false) });

/** Enregistre le document du studio ; « validate » le rend prêt au rendu s'il ne contient aucune erreur. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = await loadStudioProject(id);
  if ("error" in l) return l.error;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ errors: ["Requête invalide."] }, { status: 400 });
  const r = await saveDoc(l.sb, l.project, body.data.doc, body.data.validate);
  return NextResponse.json(r, { status: r.status });
}
