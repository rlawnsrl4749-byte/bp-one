
-- 설비보전 알림 수신자 사용자별 선택 기능

alter table public.profiles
  add column if not exists maintenance_notification_enabled boolean not null default false;

-- 통합관리자 본인은 기본 수신자로 설정
update public.profiles
set maintenance_notification_enabled=true,
    updated_at=now()
where lower(username)='kmv2';

grant select,update on public.profiles to authenticated;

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
  select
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
    and p.maintenance_notification_enabled=true
    and (
      p.role in ('super_admin','executive')
      or pc.company_code=p_company_code
      or p.default_company=p_company_code
    )
  group by p.id,p.auth_user_id;

  get diagnostics inserted_count=row_count;
  return inserted_count;
end;
$$;

grant execute on function public.notify_maintenance_request(text,text,text,text)
to authenticated;

select
  username,
  name,
  role,
  maintenance_notification_enabled
from public.profiles
order by username;
