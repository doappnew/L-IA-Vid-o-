import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Pages privées (toutes dans la coque d'application). */
export const PRIVATE = ["/dashboard", "/projects", "/admin", "/studios", "/videos", "/account", "/abonnement"];

// Rafraîchit la session et protège les pages privées.
export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const isPrivate = PRIVATE.some((p) => path === p || path.startsWith(p + "/"));
  // Supabase non configuré : pas de session possible, l'accueil affiche l'état de configuration.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
    return isPrivate ? NextResponse.redirect(new URL("/", req.url)) : NextResponse.next();
  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    },
  );
  const { data } = await supabase.auth.getUser();
  if (!data.user && isPrivate) return NextResponse.redirect(new URL("/login", req.url));
  if (data.user && path === "/login") return NextResponse.redirect(new URL("/dashboard", req.url));
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|api/health|sw.js|manifest.webmanifest|offline.html|.*\\.(?:png|webp)$).*)"] };
