-- BP ONE 첨부파일 Storage 설정
-- Supabase SQL Editor에서 전체 실행하세요.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bp-one-files',
  'bp-one-files',
  false,
  20971520,
  array[
    'image/jpeg','image/png','image/webp','image/heic','image/heif',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'text/plain'
  ]
)
on conflict (id) do update
set public=false,
    file_size_limit=excluded.file_size_limit,
    allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "BPONE storage read" on storage.objects;
create policy "BPONE storage read"
on storage.objects
for select
to authenticated
using (
  bucket_id='bp-one-files'
  and (
    (storage.foldername(name))[1] in (
      select pc.company_code
      from public.profile_companies pc
      join public.profiles p on p.id=pc.profile_id
      where p.auth_user_id=auth.uid()
        and p.status='approved'
    )
    or exists (
      select 1 from public.profiles p
      where p.auth_user_id=auth.uid()
        and p.status='approved'
        and p.role in ('super_admin','executive')
    )
  )
);

drop policy if exists "BPONE storage insert" on storage.objects;
create policy "BPONE storage insert"
on storage.objects
for insert
to authenticated
with check (
  bucket_id='bp-one-files'
  and (
    (storage.foldername(name))[1] in (
      select pc.company_code
      from public.profile_companies pc
      join public.profiles p on p.id=pc.profile_id
      where p.auth_user_id=auth.uid()
        and p.status='approved'
    )
    or exists (
      select 1 from public.profiles p
      where p.auth_user_id=auth.uid()
        and p.status='approved'
        and p.role in ('super_admin','executive')
    )
  )
);

drop policy if exists "BPONE storage update" on storage.objects;
create policy "BPONE storage update"
on storage.objects
for update
to authenticated
using (
  bucket_id='bp-one-files'
  and exists (
    select 1 from public.profiles p
    where p.auth_user_id=auth.uid()
      and p.status='approved'
      and p.role in ('admin','super_admin','executive')
  )
)
with check (
  bucket_id='bp-one-files'
  and exists (
    select 1 from public.profiles p
    where p.auth_user_id=auth.uid()
      and p.status='approved'
      and p.role in ('admin','super_admin','executive')
  )
);

drop policy if exists "BPONE storage delete" on storage.objects;
create policy "BPONE storage delete"
on storage.objects
for delete
to authenticated
using (
  bucket_id='bp-one-files'
  and exists (
    select 1 from public.profiles p
    where p.auth_user_id=auth.uid()
      and p.status='approved'
      and p.role in ('admin','super_admin','executive')
  )
);

select id,name,public,file_size_limit
from storage.buckets
where id='bp-one-files';