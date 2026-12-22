import type { SupabaseClient } from "@supabase/supabase-js";

/** Envoie un fichier dans le stockage privé en indiquant l'avancement. Renvoie un message d'erreur, ou null si c'est réussi. */
export async function uploadWithProgress(sb: SupabaseClient, path: string, file: File, mime: string, onProgress: (sent: number, total: number) => void): Promise<string | null> {
  const { data } = await sb.auth.getSession();
  if (!data.session) return "session expirée, reconnectez-vous.";
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    x.open("POST", `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/media/${path.split("/").map(encodeURIComponent).join("/")}`);
    x.setRequestHeader("Authorization", `Bearer ${data.session!.access_token}`);
    x.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
    x.setRequestHeader("Content-Type", mime);
    x.setRequestHeader("x-upsert", "false");
    x.upload.onprogress = (e) => onProgress(e.loaded, e.total || file.size);
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) return resolve(null);
      let m = ""; try { m = JSON.parse(x.responseText)?.message ?? ""; } catch { /* réponse non lisible */ }
      resolve(m || `envoi refusé (${x.status}).`);
    };
    x.onerror = () => resolve("connexion coupée pendant l'envoi. Réessayez.");
    x.send(file);
  });
}
