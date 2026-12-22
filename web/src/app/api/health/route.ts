import { databaseUp } from "@/lib/health";

// Page de santé : sans authentification (exclue du proxy). 200 si la base répond, 503 sinon, sans aucun détail.
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET() {
  const ok = await databaseUp();
  return Response.json({ ok }, { status: ok ? 200 : 503, headers });
}

export async function HEAD() {
  return new Response(null, { status: (await databaseUp()) ? 200 : 503, headers });
}
