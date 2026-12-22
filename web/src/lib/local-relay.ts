// Le ffmpeg embarqué plante dès qu'il doit résoudre un nom de domaine. Node ouvre donc le lien signé
// et le présente à ffmpeg sur une adresse locale (127.0.0.1), avec lecture partielle (Range) comme l'original.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";

export async function withLocalUrl<T>(url: string, use: (local: string) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  const server = createServer(async (req, res) => {
    const one = new AbortController();
    res.on("close", () => one.abort());
    try {
      const range = req.headers.range;
      const r = await fetch(url, { headers: range ? { Range: range } : {}, signal: AbortSignal.any([one.signal, stop.signal]) });
      const head: Record<string, string> = {};
      for (const k of ["content-type", "content-length", "content-range", "accept-ranges"]) { const v = r.headers.get(k); if (v) head[k] = v; }
      res.writeHead(r.status, head);
      if (!r.body) { res.end(); return; }
      Readable.fromWeb(r.body as Parameters<typeof Readable.fromWeb>[0]).on("error", () => res.destroy()).pipe(res);
    } catch { if (!res.headersSent) res.writeHead(502); res.end(); }
  });
  await new Promise<void>((ok, ko) => { server.once("error", ko); server.listen(0, "127.0.0.1", ok); });
  try {
    return await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}/media`);
  } finally { stop.abort(); server.closeAllConnections(); server.close(); }
}
