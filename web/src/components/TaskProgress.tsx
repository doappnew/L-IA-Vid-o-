export type Task = { title: string; name?: string; sent?: number; total?: number; note?: string };
const mo = (n: number) => (n / 1048576).toFixed(1).replace(".", ",");

/** Travail en cours bien visible : étape, pourcentage, barre. Sans total connu, la barre est animée. */
export function TaskProgress({ task }: { task: Task }) {
  const pct = task.total ? Math.min(100, Math.round(((task.sent ?? 0) / task.total) * 100)) : null;
  return (
    <div className="task" role="status" aria-live="polite">
      <div className="row"><strong><span className="spin" aria-hidden="true" />{task.title}</strong>{pct !== null && <strong>{pct} %</strong>}</div>
      {pct !== null ? <progress max={100} value={pct} aria-label={task.title} /> : <div className="bar-any" />}
      {task.name && <p className="mut name">{task.name}{task.total ? ` · ${mo(task.sent ?? 0)} / ${mo(task.total)} Mo` : ""}</p>}
      <p className="mut">{task.note ?? "Gardez cette page ouverte."}</p>
    </div>
  );
}
