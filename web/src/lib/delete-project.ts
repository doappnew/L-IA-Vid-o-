"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";

/** Supprime un projet et tous ses fichiers (import, voix, vidéos). Les règles de la base limitent au propriétaire. */
export async function deleteProject(f: FormData) {
  const id = String(f.get("project") ?? "");
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: project } = await sb.from("projects").select("id").eq("id", id).eq("user_id", auth.user.id).maybeSingle();
  if (!project) redirect("/dashboard");
  const bucket = sb.storage.from("media");
  const root = `${auth.user.id}/${project.id}`;
  const files: string[] = [];
  const dirs = [root];
  while (dirs.length) {
    const dir = dirs.pop()!;
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await bucket.list(dir, { limit: 1000, offset });
      if (error) throw new Error("Suppression impossible pour le moment. Réessayez.");
      for (const x of data) (x.id ? files : dirs).push(`${dir}/${x.name}`); // un dossier n'a pas d'identifiant
      if (data.length < 1000) break;
    }
  }
  for (let i = 0; i < files.length; i += 500) {
    const { error } = await bucket.remove(files.slice(i, i + 500));
    if (error) throw new Error("Suppression impossible pour le moment. Réessayez.");
  }
  const { error } = await sb.from("projects").delete().eq("id", project.id);
  if (error) throw new Error("Suppression impossible pour le moment. Réessayez.");
  redirect("/dashboard");
}
