
-- BP ONE 내부 알림: 설비보전 요청 등록 → 설비 담당자·관리자

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  company_code text not null,
  recipient_profile_id uuid references public.profiles(id) on delete cascade,
  recipient_auth_user_id uuid,
  notification_type text not null,
  title text not null,
  message text not null,
  target_menu text,
  target_record_id text,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_recipient_unread_idx
on public.notifications(recipient_auth_user_id,is_read,created_at desc);

alter table public.notifications enable row level security;

drop policy if exists notifications_read_own on public.notifications;
create policy notifications_read_own
on public.notifications
for select
to authenticated
using (recipient_auth_user_id=auth.uid());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own
on public.notifications
for update
to authenticated
using (recipient_auth_user_id=auth.uid())
with check (recipient_auth_user_id=auth.uid());

grant select,update on public.notifications to authenticated;

create or replace function public.notify_maintenance_request(
  p_company_code text,
  p_record_id text,
  p_title text,
  p_message text
)
returns integer
language plpgsql
security definer
set search_path=public
as $$
declare
  inserted_count integer;
begin
  insert into public.notifications(
    company_code,
    recipient_profile_id,
    recipient_auth_user_id,
    notification_type,
    title,
    message,
    target_menu,
    target_record_id
  )
  select distinct
    p_company_code,
    p.id,
    p.auth_user_id,
    'maintenance_request',
    '[설비보전] '||coalesce(nullif(p_title,''),'신규 요청'),
    coalesce(nullif(p_message,''),'신규 설비보전 요청이 등록되었습니다.'),
    'maintenance_status',
    p_record_id
  from public.profiles p
  left join public.profile_companies pc on pc.profile_id=p.id
  where p.status='approved'
    and p.auth_user_id is not null
    and (
      p.role in ('admin','super_admin','executive')
      or coalesce(p.dept,'') ~ '(설비|공무|보전|생산기술)'
      or coalesce(p.position,'') ~ '(설비|공무|보전)'
      or lower(coalesce(p.permissions::text,'')) like '%maintenance%'
      or lower(coalesce(p.permissions::text,'')) like '%설비%'
    )
    and (
      p.role in ('super_admin','executive')
      or pc.company_code=p_company_code
      or p.default_company=p_company_code
    );

  get diagnostics inserted_count=row_count;
  return inserted_count;
end;
$$;

grant execute on function public.notify_maintenance_request(text,text,text,text)
to authenticated;

select 'notifications ready' as status;
