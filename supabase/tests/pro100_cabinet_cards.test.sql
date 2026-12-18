begin;

create extension if not exists pgtap with schema extensions;
select plan(17);

select has_column('public', 'pro100_library_files', 'cabinet_type', 'cabinet card exposes cabinet_type');
select has_column('public', 'pro100_library_files', 'width_mm', 'cabinet card exposes width_mm');
select has_column('public', 'pro100_library_files', 'height_mm', 'cabinet card exposes height_mm');
select has_column('public', 'pro100_library_files', 'depth_mm', 'cabinet card exposes depth_mm');
select has_table('public', 'pro100_library_attachments', 'cabinet attachments table exists');
select col_is_fk(
  'public', 'pro100_library_attachments', 'library_file_id',
  'attachments reference a cabinet card'
);
select ok(
  (
    select c.relrowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'pro100_library_attachments'
  ),
  'attachments have RLS enabled'
);
select is(
  (
    select count(*)
    from pg_policies
    where schemaname = 'public' and tablename = 'pro100_library_attachments'
  ),
  4::bigint,
  'attachments define authenticated CRUD policies'
);

insert into auth.users (id, email)
values ('a1111111-1111-1111-1111-111111111111', 'cabinet-owner@example.test');
insert into public.profiles (id, full_name, role)
values ('a1111111-1111-1111-1111-111111111111', 'Cabinet Owner', 'owner');
insert into public.pro100_library_categories (id, slug, name)
values ('a2222222-2222-2222-2222-222222222222', 'cabinet-test', 'Cabinet test');

set local request.jwt.claims = '{"role":"authenticated","sub":"a1111111-1111-1111-1111-111111111111"}';
set local role authenticated;

select lives_ok(
  $$
    insert into public.pro100_library_files (
      id, category_id, title, storage_path, original_filename, file_size,
      cabinet_type, width_mm, height_mm, depth_mm
    ) values (
      'a3333333-3333-3333-3333-333333333333',
      'a2222222-2222-2222-2222-222222222222',
      'Szafka dolna 600',
      'cabinet-test/szafka.sto',
      'szafka.sto',
      1024,
      'dolna', 600, 720, 560
    )
  $$,
  'authenticated staff can create a cabinet card with type and dimensions'
);

select throws_ok(
  $$
    insert into public.pro100_library_files (
      category_id, title, storage_path, original_filename, file_size, width_mm
    ) values (
      'a2222222-2222-2222-2222-222222222222',
      'Invalid dimensions',
      'cabinet-test/invalid.sto',
      'invalid.sto',
      1024,
      0
    )
  $$,
  '23514',
  null,
  'cabinet dimensions must be positive'
);

select lives_ok(
  $$
    insert into public.pro100_library_attachments (
      id, library_file_id, storage_path, original_filename, file_size,
      content_type, kind
    ) values (
      'a4444444-4444-4444-4444-444444444444',
      'a3333333-3333-3333-3333-333333333333',
      'attachments/a3333333/preview.jpg',
      'preview.jpg',
      2048,
      'image/jpeg',
      'image'
    )
  $$,
  'authenticated staff can add an attachment to a cabinet card'
);

select is(
  (select count(*) from public.pro100_library_attachments),
  1::bigint,
  'authenticated staff can read cabinet attachments'
);

select throws_ok(
  $$
    insert into public.pro100_library_attachments (
      library_file_id, storage_path, original_filename, file_size, kind
    ) values (
      'a3333333-3333-3333-3333-333333333333',
      'attachments/a3333333/too-large.pdf',
      'too-large.pdf',
      26214401,
      'pdf'
    )
  $$,
  '23514',
  null,
  'attachments are limited to 25 MB'
);

select lives_ok(
  $$delete from public.pro100_library_files where id = 'a3333333-3333-3333-3333-333333333333'$$,
  'authenticated staff can delete a cabinet card'
);

reset role;
select is(
  (select count(*) from public.pro100_library_attachments),
  0::bigint,
  'deleting a cabinet card cascades to attachment rows'
);

set local request.jwt.claims = '{"role":"anon"}';
set local role anon;
select ok(
  not has_table_privilege('anon', 'public.pro100_library_attachments', 'select'),
  'anonymous users have no attachment table privilege'
);
select is(
  (select count(*) from public.pro100_library_files where title = 'Szafka dolna 600'),
  0::bigint,
  'anonymous users cannot read cabinet cards'
);
reset role;

select * from finish();
rollback;
