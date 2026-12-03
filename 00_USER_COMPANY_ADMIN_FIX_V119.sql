-- BP ONE V119 회사별 관리자·사용자 화면 권한 오류 수정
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

  v_company:=coalesce(nullif(trim(p_company_code),''),v_me.default_company,'BLUEPINE');

  if v_me.role<>'super_admin'
     and v_me.role<>'admin'
     and not exists(
       select 1
       from public.profile_companies pc
       where pc.profile_id=v_me.id
         and pc.company_code=v_company
         and pc.company_role='admin'
     ) then
    raise exception '선택한 회사의 관리자 권한이 없습니다.';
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

  if v_me.role<>'super_admin'
     and not (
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

create or replace function public.admin_set_company_role_v119(
  p_username text,
  p_company_code text,
  p_company_role text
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
  v_role text;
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

  v_company:=coalesce(nullif(trim(p_company_code),''),v_me.default_company,'BLUEPINE');
  v_role:=case when lower(coalesce(p_company_role,''))='admin' then 'admin' else 'user' end;

  if v_me.role<>'super_admin'
     and v_me.role<>'admin'
     and not exists(
       select 1
       from public.profile_companies pc
       where pc.profile_id=v_me.id
         and pc.company_code=v_company
         and pc.company_role='admin'
     ) then
    raise exception '선택한 회사의 관리자 권한이 없습니다.';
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
    raise exception '통합관리자와 임원 역할은 회사 관리자에서 변경할 수 없습니다.';
  end if;

  if v_me.role<>'super_admin'
     and not (
       v_target.default_company=v_company
       or exists(
         select 1
         from public.profile_companies pc
         where pc.profile_id=v_target.id
           and pc.company_code=v_company
       )
     ) then
    raise exception '다른 회사 사용자의 역할은 변경할 수 없습니다.';
  end if;

  insert into public.profile_companies(profile_id,company_code,company_role)
  values(v_target.id,v_company,v_role)
  on conflict(profile_id,company_code)
  do update set company_role=excluded.company_role;

  update public.profiles
  set role=case when role='admin' then 'user' else role end,
      updated_at=now()
  where id=v_target.id;

  return jsonb_build_object(
    'ok',true,
    'username',v_target.username,
    'companyCode',v_company,
    'companyRole',v_role
  );
end;
$$;

create or replace function public.admin_set_user_companies_v119(
  p_username text,
  p_company_codes text[],
  p_default_company text,
  p_company_roles jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_me public.profiles%rowtype;
  v_target public.profiles%rowtype;
  v_code text;
  v_role text;
  v_default text;
begin
  select *
    into v_me
  from public.profiles
  where auth_user_id=auth.uid()
    and status='approved'
  limit 1;

  if v_me.id is null or v_me.role<>'super_admin' then
    raise exception '통합관리자만 회사 접근 권한을 변경할 수 있습니다.';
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
    raise exception '통합관리자와 임원은 회사 접근 권한으로 변경할 수 없습니다.';
  end if;

  if coalesce(array_length(p_company_codes,1),0)=0 then
    raise exception '회사는 한 곳 이상 선택해야 합니다.';
  end if;

  v_default:=case
    when p_default_company=any(p_company_codes) then p_default_company
    else p_company_codes[1]
  end;

  delete from public.profile_companies
  where profile_id=v_target.id
    and not(company_code=any(p_company_codes));

  foreach v_code in array p_company_codes loop
    v_role:=case when lower(coalesce(p_company_roles->>v_code,''))='admin' then 'admin' else 'user' end;
    insert into public.profile_companies(profile_id,company_code,company_role)
    values(v_target.id,v_code,v_role)
    on conflict(profile_id,company_code)
    do update set company_role=excluded.company_role;
  end loop;

  update public.profiles
  set default_company=v_default,
      role=case when role='admin' then 'user' else role end,
      updated_at=now()
  where id=v_target.id;

  return jsonb_build_object(
    'ok',true,
    'username',v_target.username,
    'defaultCompany',v_default,
    'companyCodes',to_jsonb(p_company_codes),
    'companyRoles',coalesce(p_company_roles,'{}'::jsonb)
  );
end;
$$;

revoke all on function public.admin_set_user_permissions_v94(text,jsonb,text) from public;
revoke all on function public.admin_set_company_role_v119(text,text,text) from public;
revoke all on function public.admin_set_user_companies_v119(text,text[],text,jsonb) from public;

grant execute on function public.admin_set_user_permissions_v94(text,jsonb,text) to authenticated;
grant execute on function public.admin_set_company_role_v119(text,text,text) to authenticated;
grant execute on function public.admin_set_user_companies_v119(text,text[],text,jsonb) to authenticated;
