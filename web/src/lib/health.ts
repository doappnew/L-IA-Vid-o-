/** Petite lecture dans la base : elle prouve que Supabase répond et l'empêche d'être mis en pause faute d'activité.
 *  Clé publique seulement : la RLS renvoie toujours une liste vide. Résultat gardé 60 s pour ne pas surcharger la base. */
export const HEALTH_TIMEOUT_MS = 5000;
export const HEALTH_TTL_MS = 60_000;
let last: { at: number; ok: boolean } | null = null;

export async function databaseUp(fetcher: typeof fetch = fetch, now = Date.now()): Promise<boolean> {
  if (last?.ok && now - last.at < HEALTH_TTL_MS) return true;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return false;
  let ok = false;
  try {
    const res = await fetcher(`${url}/rest/v1/projects?select=id&limit=1`, { headers: { apikey: key }, cache: "no-store", signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
    ok = res.ok;
  } catch { /* délai dépassé ou base injoignable */ }
  last = { at: now, ok };
  return ok;
}
