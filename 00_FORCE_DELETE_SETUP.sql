
-- 설비보전 강제 물리 삭제 함수
drop function if exists public.force_delete_maintenance_task(
  text,text[],date,text,text,text,text,text,text,text
);

create or replace function public.force_delete_maintenance_task(
  p_company_code text,
  p_identifiers text[] default '{}',
  p_record_date date default null,
  p_title text default null,
  p_equipment_id text default null,
  p_source text default null,
  p_manager text default null,
  p_detail text default null,
  p_category text default null,
  p_status text default null
)
returns table (
  deleted_record_id text,
  deleted_module text,
  matched_by text
)
language plpgsql
security definer
set search_path=public
as $$
declare
  v_record_id text;
  v_module text;
  v_match text;
begin
  -- 1. 모든 식별값으로 우선 검색
  select mr.record_id, mr.module, 'identifier'
  into v_record_id, v_module, v_match
  from public.module_records mr
  where mr.company_code=p_company_code
    and mr.module in ('maintenance_task','maintenance_legacy')
    and (
      cardinality(p_identifiers)=0
      or mr.record_id=any(p_identifiers)
      or coalesce(mr.payload->>'id','')=any(p_identifiers)
      or coalesce(mr.payload->>'recordId','')=any(p_identifiers)
      or coalesce(mr.payload->>'record_id','')=any(p_identifiers)
      or coalesce(mr.payload->>'taskId','')=any(p_identifiers)
    )
  order by mr.updated_at desc nulls last
  limit 1;

  -- 2. 식별값 실패 시 현재 화면 필드 점수로 가장 가까운 1건 검색
  if v_record_id is null then
    select mr.record_id,
           mr.module,
           'field_score'
    into v_record_id, v_module, v_match
    from public.module_records mr
    where mr.company_code=p_company_code
      and mr.module in ('maintenance_task','maintenance_legacy')
      and (p_record_date is null or mr.record_date=p_record_date)
    order by
      (
        case when coalesce(trim(p_title),'')<>'' and (
          trim(coalesce(mr.payload->>'title',''))=trim(p_title)
          or trim(coalesce(mr.payload->>'workTitle',''))=trim(p_title)
          or trim(coalesce(mr.payload->>'taskTitle',''))=trim(p_title)
        ) then 8 else 0 end
        +
        case when coalesce(trim(p_detail),'')<>'' and (
          trim(coalesce(mr.payload->>'requestContent',''))=trim(p_detail)
          or trim(coalesce(mr.payload->>'content',''))=trim(p_detail)
          or trim(coalesce(mr.payload->>'description',''))=trim(p_detail)
          or trim(coalesce(mr.payload->>'workContent',''))=trim(p_detail)
          or trim(coalesce(mr.payload->>'actionContent',''))=trim(p_detail)
        ) then 6 else 0 end
        +
        case when coalesce(trim(p_equipment_id),'')<>'' and
          trim(coalesce(mr.payload->>'equipmentId',''))=trim(p_equipment_id)
          then 5 else 0 end
        +
        case when coalesce(trim(p_source),'')<>'' and (
          trim(coalesce(mr.payload->>'source',''))=trim(p_source)
          or trim(coalesce(mr.payload->>'taskSource',''))=trim(p_source)
        ) then 4 else 0 end
        +
        case when coalesce(trim(p_manager),'')<>'' and (
          trim(coalesce(mr.payload->>'manager',''))=trim(p_manager)
          or trim(coalesce(mr.payload->>'assignee',''))=trim(p_manager)
          or trim(coalesce(mr.payload->>'worker',''))=trim(p_manager)
        ) then 3 else 0 end
        +
        case when coalesce(trim(p_category),'')<>'' and
          trim(coalesce(mr.payload->>'category',''))=trim(p_category)
          then 2 else 0 end
        +
        case when coalesce(trim(p_status),'')<>'' and
          trim(coalesce(mr.payload->>'status',''))=trim(p_status)
          then 1 else 0 end
      ) desc,
      mr.updated_at desc nulls last,
      mr.created_at desc nulls last
    limit 1;
  end if;

  if v_record_id is null then
    return;
  end if;

  delete from public.module_records
  where company_code=p_company_code
    and module=v_module
    and record_id=v_record_id;

  if not found then
    return;
  end if;

  deleted_record_id:=v_record_id;
  deleted_module:=v_module;
  matched_by:=v_match;
  return next;
end;
$$;

grant execute on function public.force_delete_maintenance_task(
  text,text[],date,text,text,text,text,text,text,text
) to authenticated;

select 'maintenance force delete ready' as status;
