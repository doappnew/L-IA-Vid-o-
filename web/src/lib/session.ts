import { cache } from "react";
import { supabaseServer } from "./supabase/server";

/** Personne connectée, vérifiée auprès de Supabase UNE seule fois par page, même si plusieurs parties de la page la demandent. */
export const currentUser = cache(async () => (await (await supabaseServer()).auth.getUser()).data.user);
