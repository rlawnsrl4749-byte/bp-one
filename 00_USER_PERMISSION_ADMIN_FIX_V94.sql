-- BP ONE V94 사용자 화면 권한 저장 오류 수정
-- Supabase SQL Editor에서 전체 실행하세요.

create or replace function public.admin_set_user_permissions_v94(
  p_username text,
  p_permissions jsonb,
  p_company_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_me public.profiles%rowtype;
  v_target public.profiles%rowtype;
  v_company text;
begin
  select *
    into v_me
  from public.profiles
  where auth_user_id=auth.uid()
    and status='approved'
  limit 1;

  if v_me.id is null then
    raise exception '로그인 사용자 정보를 확인할 수 없습니다.';
  end if;

  if v_me.role not in ('admin','super_admin') then
    raise exception '사용자 권한을 변경할 관리자 권한이 없습니다.';
  end if;

  if coalesce(trim(p_username),'')='' then
    raise exception '변경할 사용자를 선택해주세요.';
  end if;

  if p_permissions is null or jsonb_typeof(p_permissions)<>'object' then
    raise exception '권한 데이터 형식이 올바르지 않습니다.';
  end if;

  select *
    into v_target
  from public.profiles
  where lower(username)=lower(trim(p_username))
  limit 1;

  if v_target.id is null then
    raise exception '사용자를 찾을 수 없습니다.';
  end if;

  if v_target.role in ('super_admin','executive') then
    raise exception '통합관리자와 임원 권한은 화면 권한으로 변경할 수 없습니다.';
  end if;

  v_company:=coalesce(nullif(trim(p_company_code),''),v_me.default_company,'BLUEPINE');

  if v_me.role<>'super_admin' then
    if not (
      v_me.default_company=v_company
      or exists(
        select 1
        from public.profile_companies pc
        where pc.profile_id=v_me.id
          and pc.company_code=v_company
          and pc.company_role='admin'
      )
    ) then
      raise exception '선택한 회사의 관리자 권한이 없습니다.';
    end if;

    if not (
      v_target.default_company=v_company
      or exists(
        select 1
        from public.profile_companies pc
        where pc.profile_id=v_target.id
          and pc.company_code=v_company
      )
    ) then
      raise exception '다른 회사 사용자의 권한은 변경할 수 없습니다.';
    end if;
  end if;

  update public.profiles
  set permissions=p_permissions,
      updated_at=now()
  where id=v_target.id;

  return jsonb_build_object(
    'ok',true,
    'username',v_target.username,
    'permissions',p_permissions
  );
end;
$$;

revoke all on function public.admin_set_user_permissions_v94(text,jsonb,text) from public;
grant execute on function public.admin_set_user_permissions_v94(text,jsonb,text) to authenticated;

select
  routine_name,
  security_type
from information_schema.routines
where routine_schema='public'
  and routine_name='admin_set_user_permissions_v94';
