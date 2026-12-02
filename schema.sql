-- Execute a versão atual deste arquivo no SQL Editor do Supabase.
-- O script é idempotente: pode ser executado novamente quando o app ganhar recursos.
create table if not exists public.job_applications (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists job_applications_user_updated_idx
  on public.job_applications (user_id, updated_at desc);

alter table public.job_applications enable row level security;

drop policy if exists "Users read own jobs" on public.job_applications;
create policy "Users read own jobs" on public.job_applications
  for select using (auth.uid() = user_id);

drop policy if exists "Users create own jobs" on public.job_applications;
create policy "Users create own jobs" on public.job_applications
  for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own jobs" on public.job_applications;
create policy "Users update own jobs" on public.job_applications
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own jobs" on public.job_applications;
create policy "Users delete own jobs" on public.job_applications
  for delete using (auth.uid() = user_id);

revoke all on table public.job_applications from anon;
grant select, insert, update, delete on table public.job_applications to authenticated;

-- Biblioteca privada de currículos. Os PDFs ficam no Storage, nunca nesta tabela.
create table if not exists public.user_resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  original_file_name text not null,
  language_code text not null default 'pt-BR',
  target_role text,
  storage_path text generated always as (user_id::text || '/' || id::text || '.pdf') stored,
  mime_type text not null default 'application/pdf',
  size_bytes bigint not null,
  version integer not null default 1,
  is_primary boolean not null default false,
  is_ready boolean not null default false,
  uploaded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_resumes_title_length check (char_length(btrim(title)) between 1 and 120),
  constraint user_resumes_file_name_length check (char_length(original_file_name) between 1 and 255),
  constraint user_resumes_language_length check (char_length(language_code) between 2 and 16),
  constraint user_resumes_target_role_length check (target_role is null or char_length(target_role) <= 160),
  constraint user_resumes_pdf_only check (mime_type = 'application/pdf'),
  constraint user_resumes_size_limit check (size_bytes between 1 and 5242880),
  constraint user_resumes_positive_version check (version > 0),
  constraint user_resumes_primary_is_ready check (not is_primary or is_ready),
  constraint user_resumes_storage_path_unique unique (storage_path)
);

do $$
begin
  alter table public.user_resumes
    add constraint user_resumes_primary_is_ready check (not is_primary or is_ready);
exception
  when duplicate_object then null;
end;
$$;

create index if not exists user_resumes_user_updated_idx
  on public.user_resumes (user_id, updated_at desc);

create unique index if not exists user_resumes_one_primary_idx
  on public.user_resumes (user_id)
  where is_primary;

alter table public.user_resumes enable row level security;

drop policy if exists "Users read own resumes" on public.user_resumes;
create policy "Users read own resumes" on public.user_resumes
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users create own resumes" on public.user_resumes;
create policy "Users create own resumes" on public.user_resumes
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own resumes" on public.user_resumes;
create policy "Users update own resumes" on public.user_resumes
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own resumes" on public.user_resumes;
create policy "Users delete own resumes" on public.user_resumes
  for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.user_resumes from anon;
revoke insert, update on table public.user_resumes from authenticated;
grant select, delete on table public.user_resumes to authenticated;
grant insert (user_id, title, original_file_name, language_code, target_role, mime_type, size_bytes)
  on public.user_resumes to authenticated;
grant update (title, original_file_name, language_code, target_role, size_bytes, version, is_ready, uploaded_at)
  on public.user_resumes to authenticated;

create or replace function public.touch_user_resumes_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.touch_user_resumes_updated_at() from public;

drop trigger if exists touch_user_resumes_updated_at on public.user_resumes;
create trigger touch_user_resumes_updated_at
  before update on public.user_resumes
  for each row
  execute function public.touch_user_resumes_updated_at();

-- Limita abuso de armazenamento e serializa uploads simultâneos da mesma conta.
create or replace function public.enforce_user_resume_quota()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  if (select count(*) from public.user_resumes where user_id = new.user_id) >= 20 then
    raise exception 'resume_quota_exceeded' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_user_resume_quota() from public;

drop trigger if exists enforce_user_resume_quota on public.user_resumes;
create trigger enforce_user_resume_quota
  before insert on public.user_resumes
  for each row
  execute function public.enforce_user_resume_quota();

-- A troca do currículo principal acontece em uma única transação.
create or replace function public.set_primary_resume(p_resume_id uuid)
returns setof public.user_resumes
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(current_user_id::text, 0));
  if not exists (
    select 1 from public.user_resumes
    where id = p_resume_id and user_id = current_user_id and is_ready
  ) then
    raise exception 'resume_not_found' using errcode = 'P0002';
  end if;
  update public.user_resumes
    set is_primary = false
    where user_id = current_user_id and is_primary and id <> p_resume_id;
  return query
    update public.user_resumes
      set is_primary = true
      where id = p_resume_id and user_id = current_user_id
      returning *;
end;
$$;

revoke all on function public.set_primary_resume(uuid) from public;
grant execute on function public.set_primary_resume(uuid) to authenticated;

-- Bucket autenticado: PDFs de até 5 MiB, sem URL pública permanente.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('user-resumes', 'user-resumes', false, 5242880, array['application/pdf']::text[])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- O limite também considera objetos órfãos, impedindo que a quota seja burlada
-- com exclusão direta apenas dos metadados.
create or replace function public.user_resume_storage_quota_available()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and (
      select count(*)
      from storage.objects
      where bucket_id = 'user-resumes'
        and owner_id = (select auth.uid()::text)
    ) < 20;
$$;

revoke all on function public.user_resume_storage_quota_available() from public;
grant execute on function public.user_resume_storage_quota_available() to authenticated;

drop policy if exists "Users upload own resume PDFs" on storage.objects;
create policy "Users upload own resume PDFs" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'user-resumes'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and lower(storage.extension(name)) = 'pdf'
    and public.user_resume_storage_quota_available()
    and exists (
      select 1 from public.user_resumes resume
      where resume.user_id = (select auth.uid())
        and resume.storage_path = name
    )
  );

drop policy if exists "Users download own resume PDFs" on storage.objects;
create policy "Users download own resume PDFs" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'user-resumes'
    and owner_id = (select auth.uid()::text)
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and exists (
      select 1 from public.user_resumes resume
      where resume.user_id = (select auth.uid())
        and resume.storage_path = name
    )
  );

drop policy if exists "Users replace own resume PDFs" on storage.objects;
create policy "Users replace own resume PDFs" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'user-resumes'
    and owner_id = (select auth.uid()::text)
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'user-resumes'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and lower(storage.extension(name)) = 'pdf'
    and exists (
      select 1 from public.user_resumes resume
      where resume.user_id = (select auth.uid())
        and resume.storage_path = name
    )
  );

drop policy if exists "Users delete own resume PDFs" on storage.objects;
create policy "Users delete own resume PDFs" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'user-resumes'
    and owner_id = (select auth.uid()::text)
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

-- Perfil-mestre privado. Há exatamente um perfil estruturado por conta,
-- independentemente da quantidade ou do idioma dos currículos enviados.
create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  profile_schema_version smallint not null,
  source_type text not null,
  source_metadata jsonb not null default '{}'::jsonb,
  profile_data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_profiles_schema_version_range
    check (profile_schema_version between 1 and 100),
  constraint user_profiles_source_type_length
    check (char_length(btrim(source_type)) between 1 and 64),
  constraint user_profiles_metadata_object
    check (jsonb_typeof(source_metadata) = 'object'),
  constraint user_profiles_metadata_size
    check (octet_length(source_metadata::text) <= 32768),
  constraint user_profiles_profile_object
    check (jsonb_typeof(profile_data) = 'object'),
  constraint user_profiles_profile_size
    check (octet_length(profile_data::text) <= 1048576),
  constraint user_profiles_schema_matches_payload
    check (
      case
        when jsonb_typeof(profile_data -> 'schemaVersion') = 'number'
          then (profile_data ->> 'schemaVersion')::numeric = profile_schema_version
        else false
      end
    ),
  constraint user_profiles_source_matches_payload
    check (
      case
        when jsonb_typeof(profile_data -> 'source') = 'string'
          then profile_data ->> 'source' = source_type
        else false
      end
    ),
  constraint user_profiles_skill_catalog_array
    check (
      case
        when jsonb_typeof(profile_data -> 'skillCatalog') = 'array'
          then jsonb_array_length(profile_data -> 'skillCatalog') <= 500
        else false
      end
    )
);

alter table public.user_profiles enable row level security;

drop policy if exists "Users read own profile" on public.user_profiles;
create policy "Users read own profile" on public.user_profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users create own profile" on public.user_profiles;
create policy "Users create own profile" on public.user_profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own profile" on public.user_profiles;
create policy "Users update own profile" on public.user_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users delete own profile" on public.user_profiles;
create policy "Users delete own profile" on public.user_profiles
  for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.user_profiles from anon;
revoke all on table public.user_profiles from authenticated;
grant select, delete on table public.user_profiles to authenticated;
grant insert (user_id, profile_schema_version, source_type, source_metadata, profile_data)
  on public.user_profiles to authenticated;
grant update (user_id, profile_schema_version, source_type, source_metadata, profile_data)
  on public.user_profiles to authenticated;

create or replace function public.touch_user_profiles_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.touch_user_profiles_updated_at() from public;

drop trigger if exists touch_user_profiles_updated_at on public.user_profiles;
create trigger touch_user_profiles_updated_at
  before update on public.user_profiles
  for each row
  execute function public.touch_user_profiles_updated_at();

-- Confirmação visível no SQL Editor. DDL normalmente mostra "No rows returned";
-- esta consulta final devolve uma linha para deixar claro que a estrutura existe.
select
  to_regclass('public.job_applications') is not null as vagas_ativas,
  to_regclass('public.user_resumes') is not null as curriculos_ativos,
  to_regclass('public.user_profiles') is not null as perfis_ativos,
  exists (select 1 from storage.buckets where id = 'user-resumes' and public = false) as bucket_privado_ativo;
