"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";

/** Efface le fichier d'une vidéo terminée : l'espace est libéré et elle disparaît de « Mes vidéos » (une vidéo sans fichier n'est plus listée).
 * La ligne du rendu reste en base, en lecture seule, pour le décompte mensuel. Le projet et les fichiers importés restent. */
export async function deleteRender(f: FormData) {
  const id = String(f.get("render") ?? "");
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: r } = await sb.from("renders").select("id,status,output_path").eq("id", id).eq("user_id", auth.user.id).maybeSingle();
  if (r?.status !== "done" || !r.output_path?.startsWith(`${auth.user.id}/`)) redirect("/videos?erreur=suppression");
  const { error } = await sb.storage.from("media").remove([r.output_path, r.output_path.replace(/\.mp4$/, "-controle.mp4")]);
  if (error) redirect("/videos?erreur=suppression");
  revalidatePath("/videos");
  redirect("/videos?supprimee=1");
}
