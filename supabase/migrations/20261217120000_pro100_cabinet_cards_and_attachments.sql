-- Turn each Biblioteka PRO100 row into a reusable cabinet card and allow
-- several private attachments (preview images, PDFs, extra PRO100 files, ...)
-- in the existing pro100-library bucket. Existing rows keep working: every
-- new cabinet field is nullable.

alter table public.pro100_library_files
  add column if not exists cabinet_type text,
  add column if not exists width_mm integer,
  add column if not exists height_mm integer,
  add column if not exists depth_mm integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'pro100_library_files_cabinet_type_check'
      and conrelid = 'public.pro100_library_files'::regclass
  ) then
    alter table public.pro100_library_files
      add constraint pro100_library_files_cabinet_type_check
      check (
        cabinet_type is null
        or cabinet_type in ('dolna', 'gorna', 'wysoka', 'narozna', 'wiszaca', 'inna')
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'pro100_library_files_width_mm_check'
      and conrelid = 'public.pro100_library_files'::regclass
  ) then
    alter table public.pro100_library_files
      add constraint pro100_library_files_width_mm_check
      check (width_mm is null or width_mm between 1 and 10000);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'pro100_library_files_height_mm_check'
      and conrelid = 'public.pro100_library_files'::regclass
  ) then
    alter table public.pro100_library_files
      add constraint pro100_library_files_height_mm_check
      check (height_mm is null or height_mm between 1 and 10000);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'pro100_library_files_depth_mm_check'
      and conrelid = 'public.pro100_library_files'::regclass
  ) then
    alter table public.pro100_library_files
      add constraint pro100_library_files_depth_mm_check
      check (depth_mm is null or depth_mm between 1 and 10000);
  end if;
end
$$;

create index if not exists pro100_library_files_cabinet_type_idx
  on public.pro100_library_files (cabinet_type);

create index if not exists pro100_library_files_dimensions_idx
  on public.pro100_library_files (width_mm, height_mm, depth_mm);

create table if not exists public.pro100_library_attachments (
  id uuid primary key default gen_random_uuid(),
  library_file_id uuid not null
    references public.pro100_library_files(id) on delete cascade,
  storage_path text not null unique,
  original_filename text not null
    check (char_length(trim(original_filename)) between 1 and 255),
  file_size bigint not null check (file_size > 0 and file_size <= 26214400),
  content_type text,
  kind text not null default 'other'
    check (kind in ('image', 'pdf', 'pro100', 'document', 'other')),
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pro100_library_attachments_library_file_id_idx
  on public.pro100_library_attachments (library_file_id, created_at);

create index if not exists pro100_library_attachments_kind_idx
  on public.pro100_library_attachments (library_file_id, kind);

create or replace function public.pro100_library_attachments_guard_update()
returns trigger
language plpgsql
as $$
begin
  new.library_file_id := old.library_file_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists pro100_library_attachments_guard_update
  on public.pro100_library_attachments;
create trigger pro100_library_attachments_guard_update
  before update on public.pro100_library_attachments
  for each row
  execute function public.pro100_library_attachments_guard_update();

alter table public.pro100_library_attachments enable row level security;

revoke all on public.pro100_library_attachments from anon;
grant select, insert, update, delete
  on public.pro100_library_attachments to authenticated;

drop policy if exists pro100_library_attachments_select_authenticated
  on public.pro100_library_attachments;
create policy pro100_library_attachments_select_authenticated
  on public.pro100_library_attachments
  for select to authenticated
  using (true);

drop policy if exists pro100_library_attachments_insert_authenticated
  on public.pro100_library_attachments;
create policy pro100_library_attachments_insert_authenticated
  on public.pro100_library_attachments
  for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists pro100_library_attachments_update_authenticated
  on public.pro100_library_attachments;
create policy pro100_library_attachments_update_authenticated
  on public.pro100_library_attachments
  for update to authenticated
  using (true)
  with check (true);

drop policy if exists pro100_library_attachments_delete_authenticated
  on public.pro100_library_attachments;
create policy pro100_library_attachments_delete_authenticated
  on public.pro100_library_attachments
  for delete to authenticated
  using (true);
