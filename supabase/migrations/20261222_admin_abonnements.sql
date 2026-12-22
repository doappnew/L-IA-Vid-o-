-- Espace administrateur, formules, limites d'utilisation, demandes d'abonnement.
-- Les limites sont appliquées ici, dans la base : le navigateur ne peut ni les lire en écriture ni les contourner.
create schema if not exists private;
grant usage on schema private to authenticated;

-- ---------- Tables ----------
create table if not exists private.admins (user_id uuid primary key references auth.users(id) on delete cascade);
insert into private.admins select id from auth.users where email = 'doappnew@gmail.com' and email_confirmed_at is not null on conflict do nothing;

create table if not exists public.plans (
  id text primary key check (id ~ '^[a-z]{2,20}$'),
  name text not null check (length(name) between 1 and 40),
  price_label text not null default '' check (length(price_label) <= 60), -- vide : formule cachée aux clients
  description text not null default '' check (length(description) <= 200),
  renders_month int not null check (renders_month between 0 and 10000),
  ai_day int not null check (ai_day between 0 and 10000),
  bg_month int not null check (bg_month between 0 and 10000),
  storage_mb int not null check (storage_mb between 0 and 1000000),
  position int not null default 0
);
insert into public.plans (id, name, price_label, description, renders_month, ai_day, bg_month, storage_mb, position) values
  ('free', 'Découverte', 'Gratuit', 'Pour essayer la plateforme.', 1, 15, 0, 100, 0),
  ('createur', 'Créateur', '', 'Pour publier régulièrement.', 10, 60, 3, 300, 1),
  ('pro', 'Pro', '', 'Pour les entreprises et les créateurs actifs.', 30, 150, 10, 600, 2)
on conflict (id) do nothing;

create table if not exists public.studio_access (studio text primary key, open boolean not null default false);
insert into public.studio_access values ('demo', true), ('app_ad', false), ('creator', false), ('product_ad', false), ('birthday', false), ('music_clip', false)
on conflict do nothing;

create table if not exists public.site_settings (
  key text primary key check (key in ('publisher', 'contact_email', 'contact_phone', 'country', 'payment_info')),
  value text not null default '' check (length(value) <= 600)
);

-- Absence de ligne = formule « free », compte actif.
create table if not exists private.accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_id text not null default 'free' references public.plans(id),
  plan_until timestamptz,
  bonus_renders int not null default 0 check (bonus_renders between 0 and 10000), -- vidéos offertes, sans date limite
  blocked boolean not null default false,
  blocked_reason text not null default ''
);

create table if not exists private.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('render', 'preview', 'ai', 'bg')),
  project_id uuid, render_id uuid,
  bonus boolean not null default false,
  refunded boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists usage_user_idx on private.usage_events (user_id, action, created_at desc);
create index if not exists usage_render_idx on private.usage_events (render_id) where render_id is not null;

create table if not exists private.subscription_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.plans(id),
  contact text not null check (length(contact) between 5 and 120),
  message text not null default '' check (length(message) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'refused')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index if not exists one_pending_request on private.subscription_requests (user_id) where status = 'pending';

create table if not exists private.admin_log (
  id bigint generated always as identity primary key,
  admin_id uuid, action text not null, target text, detail jsonb not null default '{}', created_at timestamptz not null default now()
);

alter table private.admins enable row level security;
alter table private.accounts enable row level security;
alter table private.usage_events enable row level security;
alter table private.subscription_requests enable row level security;
alter table private.admin_log enable row level security;
revoke all on all tables in schema private from anon, authenticated;

alter table public.plans enable row level security;
alter table public.studio_access enable row level security;
alter table public.site_settings enable row level security;
revoke all on public.plans, public.studio_access, public.site_settings from anon, authenticated;
grant select on public.plans, public.studio_access, public.site_settings to anon, authenticated;
drop policy if exists "lecture" on public.plans; create policy "lecture" on public.plans for select using (true);
drop policy if exists "lecture" on public.studio_access; create policy "lecture" on public.studio_access for select using (true);
drop policy if exists "lecture" on public.site_settings; create policy "lecture" on public.site_settings for select using (true);

-- ---------- Règles internes ----------
create or replace function private.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from private.admins where user_id = (select auth.uid())) $$;

create or replace function private.is_blocked() returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce((select blocked from private.accounts where user_id = (select auth.uid())), false) $$;

/* Formule en cours : une formule expirée redevient « free ». */
create or replace function private.plan_of(p_user uuid) returns public.plans language sql stable security definer set search_path = '' as
$$ select p.* from public.plans p where p.id = coalesce(
     (select a.plan_id from private.accounts a where a.user_id = p_user and (a.plan_until is null or a.plan_until > now())), 'free') $$;

create or replace function private.used(p_user uuid, p_action text) returns int language sql stable security definer set search_path = '' as
$$ select count(*)::int from private.usage_events where user_id = p_user and action = p_action and not refunded and not bonus
     and created_at >= date_trunc(case when p_action = 'ai' then 'day' else 'month' end, now()) $$;

create or replace function private.storage_bytes(p_user uuid) returns bigint language sql stable security definer set search_path = '' as
$$ select coalesce(sum((metadata->>'size')::bigint), 0)::bigint from storage.objects
     where bucket_id = 'media' and name like p_user::text || '/%' $$;

create or replace function private.can_upload() returns boolean language sql stable security definer set search_path = '' as
$$ select not private.is_blocked() and (private.is_admin()
     or private.storage_bytes(auth.uid()) < (private.plan_of(auth.uid())).storage_mb::bigint * 1048576) $$;

create or replace function private.studio_open(p_studio text) returns boolean language sql stable security definer set search_path = '' as
$$ select private.is_admin() or coalesce((select open from public.studio_access where studio = p_studio), false) $$;

/* Vérifie puis compte une utilisation. Renvoie null si c'est accepté, sinon le motif. */
create or replace function private.take(p_action text, p_project uuid, p_render uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); pl public.plans; lim int; n int; is_bonus boolean := false;
begin
  if u is null then return 'Non connecté.'; end if;
  perform pg_advisory_xact_lock(hashtext('quota:' || u::text));
  if private.is_blocked() then return 'Votre compte est suspendu. Contactez-nous.'; end if;
  if not private.is_admin() then
    pl := private.plan_of(u);
    lim := case p_action when 'render' then pl.renders_month when 'preview' then pl.renders_month * 3 when 'ai' then pl.ai_day when 'bg' then pl.bg_month end;
    n := private.used(u, p_action);
    if n >= lim then
      if p_action = 'render' then
        update private.accounts set bonus_renders = bonus_renders - 1 where user_id = u and bonus_renders > 0;
        is_bonus := found;
      end if;
      if not is_bonus then
        return case p_action
          when 'render' then format('Limite atteinte : %s vidéo(s) par mois avec la formule « %s ».', lim, pl.name)
          when 'preview' then format('Limite atteinte : %s aperçus par mois avec la formule « %s ».', lim, pl.name)
          when 'ai' then format('Limite atteinte : %s demandes à l''IA par jour avec la formule « %s ». Réessayez demain.', lim, pl.name)
          else format('Limite atteinte : %s remplacement(s) de décor par mois avec la formule « %s ».', lim, pl.name) end;
      end if;
    end if;
  end if;
  insert into private.usage_events (user_id, action, project_id, render_id, bonus) values (u, p_action, p_project, p_render, is_bonus);
  return null;
end $$;

-- ---------- Fonctions appelées par le site (utilisateur connecté) ----------
create or replace function public.use_quota(p_action text, p_project uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_action not in ('ai', 'bg') then return 'Action inconnue.'; end if;
  if not exists (select 1 from public.projects where id = p_project and user_id = auth.uid() and private.studio_open(studio))
    then return 'Projet introuvable ou studio non ouvert.'; end if;
  return private.take(p_action, p_project, null);
end $$;

/* Crée une demande de rendu : seule façon d'en créer une. Un rendu en échec est recrédité (déclencheur plus bas). */
create or replace function public.start_render(p_project uuid, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); s uuid; r uuid := gen_random_uuid(); why text; st text;
begin
  if u is null then return jsonb_build_object('status', 401, 'error', 'Non connecté.'); end if;
  if p_kind not in ('final', 'preview') then return jsonb_build_object('status', 400, 'error', 'Type de rendu inconnu.'); end if;
  perform pg_advisory_xact_lock(hashtext('quota:' || u::text));
  select studio into st from public.projects where id = p_project and user_id = u;
  if st is null then return jsonb_build_object('status', 404, 'error', 'Projet introuvable.'); end if;
  if not private.studio_open(st) then return jsonb_build_object('status', 403, 'error', 'Ce studio sera bientôt disponible.'); end if;
  select id into s from public.storyboards where project_id = p_project and validated order by version desc limit 1;
  if s is null then return jsonb_build_object('status', 409, 'error', 'Validez d''abord le montage.'); end if;
  -- Demandes jamais démarrées (15 min) ou rendus interrompus (75 min, au-delà du maximum de GitHub) : clos et recrédités.
  update public.renders set status = 'failed', error = 'Le rendu n''a pas abouti. Relancez-le.'
    where project_id = p_project and ((status = 'queued' and created_at < now() - interval '15 minutes') or (status = 'running' and created_at < now() - interval '75 minutes'));
  if exists (select 1 from public.renders where project_id = p_project and kind = p_kind and status in ('queued', 'running'))
    then return jsonb_build_object('status', 409, 'error', 'Un rendu est déjà en cours pour ce projet.'); end if;
  why := private.take(case p_kind when 'final' then 'render' else 'preview' end, p_project, r);
  if why is not null then return jsonb_build_object('status', 402, 'error', why); end if;
  insert into public.renders (id, project_id, user_id, storyboard_id, status, progress, kind) values (r, p_project, u, s, 'queued', 0, p_kind);
  return jsonb_build_object('status', 200, 'id', r);
end $$;

/* Annule une demande pas encore démarrée (lancement refusé). Le moteur de rendu ignore toute demande qui n'est plus « queued ». */
create or replace function public.cancel_render(p_render uuid, p_error text) returns void
language sql security definer set search_path = '' as
$$ update public.renders set status = 'failed', error = left(p_error, 300) where id = p_render and user_id = auth.uid() and status = 'queued' $$;

create or replace function private.refund_failed_render() returns trigger language plpgsql security definer set search_path = '' as $$
declare e private.usage_events;
begin
  update private.usage_events set refunded = true where render_id = new.id and not refunded returning * into e;
  if e.bonus then update private.accounts set bonus_renders = bonus_renders + 1 where user_id = e.user_id; end if;
  return null;
end $$;
drop trigger if exists renders_refund on public.renders;
create trigger renders_refund after update of status on public.renders for each row
  when (new.status = 'failed' and old.status is distinct from 'failed') execute function private.refund_failed_render();

create or replace function public.my_account() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'admin', private.is_admin(), 'blocked', private.is_blocked(),
    'blockedReason', coalesce((select blocked_reason from private.accounts where user_id = auth.uid()), ''),
    'plan', to_jsonb(private.plan_of(auth.uid())),
    'planUntil', (select plan_until from private.accounts where user_id = auth.uid() and plan_id <> 'free' and (plan_until is null or plan_until > now())),
    'bonusRenders', coalesce((select bonus_renders from private.accounts where user_id = auth.uid()), 0),
    'used', jsonb_build_object('renders', private.used(auth.uid(), 'render'), 'ai', private.used(auth.uid(), 'ai'), 'bg', private.used(auth.uid(), 'bg'),
      'storageMb', round(private.storage_bytes(auth.uid()) / 1048576.0)),
    'openStudios', (select coalesce(jsonb_agg(studio), '[]') from public.studio_access where open),
    'request', (select jsonb_build_object('planId', plan_id, 'status', status, 'createdAt', created_at) from private.subscription_requests where user_id = auth.uid() order by created_at desc limit 1))
  where auth.uid() is not null $$;

create or replace function public.request_subscription(p_plan text, p_contact text, p_message text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return 'Non connecté.'; end if;
  if private.is_blocked() then return 'Votre compte est suspendu. Contactez-nous.'; end if;
  if not exists (select 1 from public.plans where id = p_plan and id <> 'free' and price_label <> '') then return 'Formule non disponible.'; end if;
  if length(trim(coalesce(p_contact, ''))) not between 5 and 120 then return 'Indiquez un numéro WhatsApp ou une adresse e-mail.'; end if;
  if (select count(*) from private.subscription_requests where user_id = auth.uid() and created_at > now() - interval '1 day') >= 5 then return 'Trop de demandes aujourd''hui.'; end if;
  insert into private.subscription_requests (user_id, plan_id, contact, message) values (auth.uid(), p_plan, trim(p_contact), left(trim(coalesce(p_message, '')), 500))
    on conflict (user_id) where status = 'pending' do update set plan_id = excluded.plan_id, contact = excluded.contact, message = excluded.message, created_at = now();
  return null;
end $$;

-- ---------- Fonctions de l'administrateur (refusées aux autres) ----------
create or replace function private.require_admin() returns void language plpgsql stable security definer set search_path = '' as
$$ begin if not private.is_admin() then raise exception 'Réservé aux administrateurs.' using errcode = '42501'; end if; end $$;
create or replace function private.log(p_action text, p_target text, p_detail jsonb) returns void language sql security definer set search_path = '' as
$$ insert into private.admin_log (admin_id, action, target, detail) values (auth.uid(), p_action, p_target, coalesce(p_detail, '{}')) $$;

create or replace function public.admin_overview() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'users', (select count(*) from auth.users), 'usersWeek', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'subscribers', (select count(*) from private.accounts where plan_id <> 'free' and (plan_until is null or plan_until > now())),
    'blocked', (select count(*) from private.accounts where blocked),
    'pending', (select count(*) from private.subscription_requests where status = 'pending'),
    'projects', (select count(*) from public.projects),
    'rendersMonth', (select count(*) from public.renders where status = 'done' and created_at >= date_trunc('month', now())),
    'failedMonth', (select count(*) from public.renders where status = 'failed' and created_at >= date_trunc('month', now())),
    'aiToday', (select count(*) from private.usage_events where action = 'ai' and created_at >= date_trunc('day', now())),
    'storageMb', (select round(coalesce(sum((metadata->>'size')::bigint), 0) / 1048576.0) from storage.objects),
    'lastRenders', (select coalesce(jsonb_agg(x), '[]') from (select r.id, r.status, r.progress, r.kind, r.error, r.created_at, p.name, p.studio, u.email
       from public.renders r join public.projects p on p.id = r.project_id join auth.users u on u.id = r.user_id order by r.created_at desc limit 12) x));
end $$;

create or replace function public.admin_users(p_search text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(x), '[]') from (
    select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null as confirmed,
      exists (select 1 from private.admins a where a.user_id = u.id) as admin,
      (private.plan_of(u.id)).id as plan_id, (private.plan_of(u.id)).name as plan_name, ac.plan_until,
      coalesce(ac.blocked, false) as blocked, coalesce(ac.blocked_reason, '') as blocked_reason, coalesce(ac.bonus_renders, 0) as bonus,
      private.used(u.id, 'render') as renders, private.used(u.id, 'ai') as ai, round(private.storage_bytes(u.id) / 1048576.0) as storage_mb,
      (select count(*) from public.projects p where p.user_id = u.id) as projects
    from auth.users u left join private.accounts ac on ac.user_id = u.id
    where coalesce(p_search, '') = '' or position(lower(p_search) in lower(u.email)) > 0
    order by u.created_at desc limit 50) x);
end $$;

create or replace function public.admin_set_account(p_user uuid, p_plan text, p_months int, p_bonus int, p_blocked boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_blocked and exists (select 1 from private.admins where user_id = p_user) then raise exception 'Un administrateur ne peut pas être suspendu.'; end if;
  if p_months is not null and p_months not between 0 and 36 then raise exception 'Durée invalide.'; end if;
  insert into private.accounts (user_id) values (p_user) on conflict do nothing;
  -- p_months : null = ne pas toucher à la formule ; 0 = sans date de fin.
  update private.accounts set
    plan_until = case when p_months is null then plan_until when p_plan = 'free' or p_months = 0 then null
      else (case when plan_id = p_plan then greatest(now(), coalesce(plan_until, now())) else now() end) + make_interval(months => p_months) end,
    plan_id = case when p_months is null then plan_id else p_plan end,
    bonus_renders = coalesce(p_bonus, bonus_renders), blocked = coalesce(p_blocked, blocked),
    blocked_reason = case when p_blocked is null then blocked_reason when p_blocked then left(coalesce(p_reason, ''), 200) else '' end
  where user_id = p_user;
  perform private.log('compte', (select email from auth.users where id = p_user),
    jsonb_strip_nulls(jsonb_build_object('formule', case when p_months is not null then p_plan end, 'mois', p_months, 'offertes', p_bonus, 'suspendu', p_blocked, 'motif', nullif(p_reason, ''))));
end $$;

create or replace function public.admin_requests() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(x), '[]') from (select q.id, q.contact, q.message, q.status, q.created_at, u.email, p.name as plan_name, p.price_label
    from private.subscription_requests q join auth.users u on u.id = q.user_id join public.plans p on p.id = q.plan_id
    order by (q.status = 'pending') desc, q.created_at desc limit 50) x);
end $$;

create or replace function public.admin_decide_request(p_id uuid, p_approve boolean, p_months int) returns void
language plpgsql security definer set search_path = '' as $$
declare q private.subscription_requests;
begin
  perform private.require_admin();
  if p_approve and coalesce(p_months, 0) not between 1 and 36 then raise exception 'Durée invalide.'; end if;
  update private.subscription_requests set status = case when p_approve then 'approved' else 'refused' end, decided_at = now()
    where id = p_id and status = 'pending' returning * into q;
  if q.id is null then raise exception 'Demande déjà traitée.'; end if;
  if p_approve then perform public.admin_set_account(q.user_id, q.plan_id, p_months, null, null, null);
  else perform private.log('demande refusée', (select email from auth.users where id = q.user_id), jsonb_build_object('formule', q.plan_id)); end if;
end $$;

create or replace function public.admin_save_plan(p_id text, p_name text, p_price text, p_description text, p_renders int, p_ai int, p_bg int, p_storage int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.plans set name = trim(p_name), price_label = trim(p_price), description = trim(p_description), renders_month = p_renders, ai_day = p_ai, bg_month = p_bg, storage_mb = p_storage where id = p_id;
  if not found then raise exception 'Formule introuvable.'; end if;
  perform private.log('formule', p_id, jsonb_build_object('prix', p_price, 'videos', p_renders, 'ia', p_ai, 'decors', p_bg, 'stockage', p_storage));
end $$;

create or replace function public.admin_set_studio(p_studio text, p_open boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.studio_access set open = p_open where studio = p_studio;
  if not found then raise exception 'Studio inconnu.'; end if;
  perform private.log(case when p_open then 'studio ouvert' else 'studio fermé' end, p_studio, null);
end $$;

create or replace function public.admin_save_settings(p_values jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  insert into public.site_settings (key, value) select key, trim(value) from jsonb_each_text(p_values) on conflict (key) do update set value = excluded.value;
  perform private.log('informations du site', null, null);
end $$;

create or replace function public.admin_log_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(x), '[]') from (select l.id, l.action, l.target, l.detail, l.created_at, u.email from private.admin_log l left join auth.users u on u.id = l.admin_id order by l.id desc limit 60) x);
end $$;

-- ---------- Droits d'exécution ----------
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_blocked(), private.can_upload() to authenticated;
do $$ declare f text; begin
  foreach f in array array['use_quota(text,uuid)', 'start_render(uuid,text)', 'cancel_render(uuid,text)', 'my_account()', 'request_subscription(text,text,text)',
    'admin_overview()', 'admin_users(text)', 'admin_set_account(uuid,text,int,int,boolean,text)', 'admin_requests()', 'admin_decide_request(uuid,boolean,int)',
    'admin_save_plan(text,text,text,text,int,int,int,int)', 'admin_set_studio(text,boolean)', 'admin_save_settings(jsonb)', 'admin_log_list()'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- Règles d'accès supplémentaires ----------
drop policy if exists "compte actif" on public.projects;
create policy "compte actif" on public.projects as restrictive for insert to authenticated with check (not (select private.is_blocked()));
drop policy if exists "fichier du compte (ajout)" on public.assets;
create policy "fichier du compte (ajout)" on public.assets as restrictive for insert to authenticated with check (split_part(storage_path, '/', 1) = (select auth.uid())::text);
drop policy if exists "fichier du compte (modification)" on public.assets;
create policy "fichier du compte (modification)" on public.assets as restrictive for update to authenticated using (true) with check (split_part(storage_path, '/', 1) = (select auth.uid())::text);
drop policy if exists "espace de stockage" on storage.objects;
create policy "espace de stockage" on storage.objects as restrictive for insert to authenticated with check (bucket_id <> 'media' or (select private.can_upload()));

-- Fonction technique qui n'a pas à être appelée depuis l'extérieur.
do $$ begin if exists (select 1 from pg_proc where proname = 'rls_auto_enable' and pronamespace = 'public'::regnamespace) then
  revoke execute on function public.rls_auto_enable() from public, anon, authenticated; end if; end $$;
