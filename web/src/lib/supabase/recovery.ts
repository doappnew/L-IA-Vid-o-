import { createClient } from "@supabase/supabase-js";

/** Client réservé au mot de passe oublié. Le lien doit marcher même s'il s'ouvre dans un autre navigateur
 *  (Gmail sur téléphone, par exemple) : flux « implicit », sans secret gardé dans le navigateur d'origine.
 *  Rien n'est enregistré : la session de récupération disparaît avec la page. */
export const supabaseRecovery = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: true, storageKey: "donestudio-recovery" },
  });
