import { NextResponse } from "next/server";
import { supabaseServer } from "./supabase/server";
import { loadVisuals } from "./project-data";

/** Utilisateur connecté + projet (RLS) + captures, palettes et fonds candidats. */
export async function loadProject(id: string, extractMissing: boolean) {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return { error: NextResponse.json({ error: "Non connecté." }, { status: 401 }) } as const;
  const { data: project } = await sb.from("projects")
    .select("id,name,description,objective,prompt,duration_sec,language,style,brand_primary,brand_secondary").eq("id", id).maybeSingle();
  if (!project) return { error: NextResponse.json({ error: "Projet introuvable." }, { status: 404 }) } as const;
  const v = await loadVisuals(sb, id, { primary: project.brand_primary, secondary: project.brand_secondary }, extractMissing);
  return { sb, project, ...v } as const;
}
