-- BP ONE 전자결재 사용자·첨부파일 복구 V9
-- Supabase SQL Editor에서 전체 실행하세요.

create or replace function public.list_approval_users_v2(
  p_company_code text default null
)
returns table(
  username text,
  name text,
  dept text,
  position text,
  role text,
  status text,
  permissions jsonb,
  default_company text
)
language sql
stable
security definer
set search_path=public
as $$
  with me as (
    select p.id,p.role,p.default_company
    from public.profiles p
    where p.auth_user_id=auth.uid()
      and p.status='approved'
    limit 1
  ),
  requested as (
    select coalesce(
      nullif(p_company_code,''),
      (select default_company from me),
      'BLUEPINE'
    ) as company_code
  )
  select distinct
    p.username,p.name,p.dept,p.position,p.role,p.status,
    coalesce(p.permissions,'{}'::jsonb) as permissions,
    p.default_company
  from public.profiles p
  left join public.profile_companies pc on pc.profile_id=p.id
  cross join requested r
  where exists(select 1 from me)
    and p.status='approved'
    and (
      p.role='super_admin'
      or p.default_company=r.company_code
      or pc.company_code=r.company_code
    )
  order by p.dept nulls last,p.position nulls last,p.name,p.username;
$$;

revoke all on function public.list_approval_users_v2(text) from public;
grant execute on function public.list_approval_users_v2(text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values(
  'bp-one-files','bp-one-files',false,20971520,
  array[
    'image/jpeg','image/png','image/webp','image/heic','image/heif','image/gif','image/bmp',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel','text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-powerpoint',
    'application/x-hwp','application/haansofthwp',
    'application/vnd.hancom.hwp','application/vnd.hancom.hwpx',
    'text/plain','application/zip','application/x-zip-compressed',
    'application/octet-stream'
  ]
)
on conflict(id) do update
set public=false,
    file_size_limit=excluded.file_size_limit,
    allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "BPONE storage read" on storage.objects;
create policy "BPONE storage read"
on storage.objects for select to authenticated
using(
  bucket_id='bp-one-files'
  and (
    (storage.foldername(name))[1] in (
      select pc.company_code
      from public.profile_companies pc
      join public.profiles p on p.id=pc.profile_id
      where p.auth_user_id=auth.uid() and p.status='approved'
    )
    or exists(
      select 1 from public.profiles p
      where p.auth_user_id=auth.uid()
        and p.status='approved'
        and p.role in('admin','super_admin','executive')
    )
  )
);

drop policy if exists "BPONE storage insert" on storage.objects;
create policy "BPONE storage insert"
on storage.objects for insert to authenticated
with check(
  bucket_id='bp-one-files'
  and (
    (storage.foldername(name))[1] in (
      select pc.company_code
      from public.profile_companies pc
      join public.profiles p on p.id=pc.profile_id
      where p.auth_user_id=auth.uid() and p.status='approved'
    )
    or exists(
      select 1 from public.profiles p
      where p.auth_user_id=auth.uid()
        and p.status='approved'
        and p.role in('admin','super_admin','executive')
    )
  )
);

select username,name,dept,position,role,status
from public.list_approval_users_v2('BLUEPINE');

select id,name,public,file_size_limit,allowed_mime_types
from storage.buckets
where id='bp-one-files';
