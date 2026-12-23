/** Page d'attente : affichée tout de suite au toucher, pendant que le serveur prépare le contenu. */
export function Skeleton({ rows = 3, media = false }: { rows?: number; media?: boolean }) {
  return (
    <main className="page" aria-busy="true">
      <span className="sr-only" role="status">Chargement…</span>
      <div className="sk sk-title" />
      {media && <div className="sk sk-media" />}
      {Array.from({ length: rows }, (_, i) => <div key={i} className="sk sk-row" />)}
    </main>
  );
}
