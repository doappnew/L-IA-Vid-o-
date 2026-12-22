import { NextResponse } from "next/server";
import { z } from "zod";
import { loadStudioProject } from "@/lib/studio-access";
import { limitError, probeUrl } from "@/lib/media-probe";

export const maxDuration = 60;
const Body = z.object({ assetId: z.string().uuid() });

/**
 * Mesure côté serveur un média qui vient d'être importé (durée, taille, présence du son)
 * et applique les limites. Un média hors limites est supprimé.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = await loadStudioProject(id);
  if ("error" in l) return l.error;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const { data: a } = await l.sb.from("assets").select("id,kind,storage_path,filename").eq("id", body.data.assetId).eq("project_id", id).maybeSingle();
  if (!a) return NextResponse.json({ error: "Média introuvable." }, { status: 404 });
  const { data: signed } = await l.sb.storage.from("media").createSignedUrl(a.storage_path, 600);
  if (!signed?.signedUrl) return NextResponse.json({ error: "Lien du média indisponible." }, { status: 500 });
  let meta;
  try { meta = await probeUrl(signed.signedUrl).catch(() => probeUrl(signed.signedUrl)); } // un second essai
  catch (e) {
    console.error("Mesure d'un média impossible :", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: `« ${a.filename} » : vérification impossible pour le moment. Ce n'est pas votre fichier : supprimez-le de la liste et réessayez dans un instant.` }, { status: 500 });
  }
  const bad = limitError(a.kind, meta, l.project.studio);
  if (bad) {
    await l.sb.storage.from("media").remove([a.storage_path]);
    await l.sb.from("assets").delete().eq("id", a.id);
    return NextResponse.json({ error: `« ${a.filename} » refusé : ${bad}` }, { status: 422 });
  }
  const { error } = await l.sb.from("assets").update({ meta }).eq("id", a.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ meta });
}
