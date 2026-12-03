-- BP ONE V120 통합관리자·임원 역할 변경 오류 수정
-- Supabase SQL Editor에서 전체 실행하세요.

create or replace function public.admin_set_global_role_v120(
  p_username text,
  p_role text
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_me public.profiles%rowtype;
  v_target public.profiles%rowtype;
  v_role text;
begin
  select *
    into v_me
  from public.profiles
  where auth_user_id=auth.uid()
    and status='approved'
  limit 1;

  if v_me.id is null or v_me.role<>'super_admin' then
    raise exception '통합관리자만 전체 역할을 변경할 수 있습니다.';
  end if;

  v_role:=lower(coalesce(trim(p_role),''));
  if v_role not in ('user','executive','super_admin') then
    raise exception '변경할 역할이 올바르지 않습니다.';
  end if;

  select *
    into v_target
  from public.profiles
  where lower(username)=lower(trim(p_username))
  limit 1;

  if v_target.id is null then
    raise exception '사용자를 찾을 수 없습니다.';
  end if;

  if v_target.id=v_me.id and v_role<>'super_admin' then
    raise exception '현재 로그인한 통합관리자 본인의 권한은 해제할 수 없습니다.';
  end if;

  update public.profiles
  set role=v_role,
      updated_at=now()
  where id=v_target.id;

  if v_role in ('super_admin','executive') then
    insert into public.profile_companies(profile_id,company_code,company_role)
    values
      (v_target.id,'BLUEPINE',case when v_role='super_admin' then 'admin' else 'user' end),
      (v_target.id,'PINEFROZEN',case when v_role='super_admin' then 'admin' else 'user' end)
    on conflict(profile_id,company_code)
    do update set company_role=excluded.company_role;
  elsif v_role='user' then
    update public.profile_companies
    set company_role='user'
    where profile_id=v_target.id;
  end if;

  return jsonb_build_object(
    'ok',true,
    'username',v_target.username,
    'role',v_role
  );
end;
$$;

revoke all on function public.admin_set_global_role_v120(text,text) from public;
grant execute on function public.admin_set_global_role_v120(text,text) to authenticated;
