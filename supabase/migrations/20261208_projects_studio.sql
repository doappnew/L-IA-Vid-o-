-- Studios : ajout rétrocompatible (aucune colonne supprimée ni renommée).
-- Les projets existants deviennent automatiquement des projets « demo » en 16:9.
alter table public.projects
  add column if not exists studio text not null default 'demo',
  add column if not exists format text not null default '16:9',
  add column if not exists settings jsonb not null default '{}'::jsonb;

alter table public.projects drop constraint if exists projects_studio_check;
alter table public.projects add constraint projects_studio_check
  check (studio in ('demo', 'app_ad', 'creator', 'product_ad', 'birthday', 'music_clip'));

alter table public.projects drop constraint if exists projects_format_check;
alter table public.projects add constraint projects_format_check
  check (format in ('16:9', '9:16', '1:1'));

alter table public.projects drop constraint if exists projects_settings_check;
alter table public.projects add constraint projects_settings_check
  check (jsonb_typeof(settings) = 'object');
