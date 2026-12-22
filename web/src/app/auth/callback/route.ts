import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Retour de Google : échange le code contre une session (cookies), puis entre dans l'application. */
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code");
  const ok = code ? !(await (await supabaseServer()).auth.exchangeCodeForSession(code)).error : false;
  redirect(ok ? "/dashboard" : "/login?erreur=google");
}
