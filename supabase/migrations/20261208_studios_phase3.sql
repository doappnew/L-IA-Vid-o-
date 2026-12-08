-- Studios (Phase 3) : ajouts rétrocompatibles uniquement.
-- 1) Type de rendu : vidéo finale ou aperçu basse définition. Les rendus existants restent « final ».
alter table public.renders add column if not exists kind text not null default 'final';
alter table public.renders drop constraint if exists renders_kind_check;
alter table public.renders add constraint renders_kind_check check (kind in ('final', 'preview'));

-- 2) Mesures réelles d'un média (durée, taille), relevées côté serveur.
alter table public.assets add column if not exists meta jsonb;

-- 3) Traitements asynchrones (suppression d'arrière-plan du studio Vidéo créateur).
create table if not exists public.media_jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  asset_id uuid references public.assets(id) on delete set null,
  kind text not null default 'bg_removal' check (kind in ('bg_removal')),
  provider text not null check (provider in ('replicate', 'bria')),
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  external_id text,
  duration_sec numeric,
  cost_estimate_usd numeric,
  source_path text not null,
  result_path text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists media_jobs_project_idx on public.media_jobs(project_id, created_at desc);
alter table public.media_jobs enable row level security;
drop policy if exists "own media jobs" on public.media_jobs;
create policy "own media jobs" on public.media_jobs for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Secours Bria : résultat en vidéo transparente (WebM) stocké dans le bucket privé « media ».
update storage.buckets
set allowed_mime_types = (select array(select distinct unnest(coalesce(allowed_mime_types, '{}') || array['video/webm'])))
where id = 'media';
