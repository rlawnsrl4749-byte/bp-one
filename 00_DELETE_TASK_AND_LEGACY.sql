
-- 설비보전 작업 삭제: 현재자료 + 이전자료 통합 검색
drop function if exists public.delete_maintenance_task_by_identity(
  text,text[],date,text,text
);

create or replace function public.delete_maintenance_task_by_identity(
  p_company_code text,
  p_identifiers text[] default '{}',
  p_record_date date default null,
  p_title text default null,
  p_equipment_id text default null,
  p_source text default null,
  p_manager text default null,
  p_detail text default null
)
returns table (
  deleted_record_id text,
  deleted_module text,
  matched_by text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_record_id text;
  v_module text;
  v_match text;
begin
  -- 1. 실제 record_id 또는 payload 식별값으로 찾기
  select mr.record_id,
         mr.module,
         case
           when mr.record_id = any(p_identifiers) then 'record_id'
           when coalesce(mr.payload->>'id','') = any(p_identifiers) then 'payload.id'
           when coalesce(mr.payload->>'recordId','') = any(p_identifiers) then 'payload.recordId'
           when coalesce(mr.payload->>'record_id','') = any(p_identifiers) then 'payload.record_id'
           when coalesce(mr.payload->>'taskId','') = any(p_identifiers) then 'payload.taskId'
           else 'identifier'
         end
  into v_record_id, v_module, v_match
  from public.module_records mr
  where mr.company_code = p_company_code
    and mr.module in ('maintenance_task','maintenance_legacy')
    and mr.canceled = false
    and cardinality(p_identifiers) > 0
    and (
      mr.record_id = any(p_identifiers)
      or coalesce(mr.payload->>'id','') = any(p_identifiers)
      or coalesce(mr.payload->>'recordId','') = any(p_identifiers)
      or coalesce(mr.payload->>'record_id','') = any(p_identifiers)
      or coalesce(mr.payload->>'taskId','') = any(p_identifiers)
    )
  order by mr.updated_at desc nulls last
  limit 1;

  -- 2. 날짜 + 제목으로 찾기
  if v_record_id is null and p_record_date is not null and coalesce(trim(p_title),'') <> '' then
    select mr.record_id, mr.module, 'date_title'
    into v_record_id, v_module, v_match
    from public.module_records mr
    where mr.company_code = p_company_code
      and mr.module in ('maintenance_task','maintenance_legacy')
      and mr.canceled = false
      and mr.record_date = p_record_date
      and (
        trim(coalesce(mr.payload->>'title','')) = trim(p_title)
        or trim(coalesce(mr.payload->>'workTitle','')) = trim(p_title)
        or trim(coalesce(mr.payload->>'taskTitle','')) = trim(p_title)
      )
    order by
      case when mr.module='maintenance_task' then 0 else 1 end,
      mr.updated_at desc nulls last
    limit 1;
  end if;

  -- 3. 날짜 + 상세내용으로 찾기
  if v_record_id is null and p_record_date is not null and coalesce(trim(p_detail),'') <> '' then
    select mr.record_id, mr.module, 'date_detail'
    into v_record_id, v_module, v_match
    from public.module_records mr
    where mr.company_code = p_company_code
      and mr.module in ('maintenance_task','maintenance_legacy')
      and mr.canceled = false
      and mr.record_date = p_record_date
      and (
        trim(coalesce(mr.payload->>'requestContent','')) = trim(p_detail)
        or trim(coalesce(mr.payload->>'content','')) = trim(p_detail)
        or trim(coalesce(mr.payload->>'description','')) = trim(p_detail)
        or trim(coalesce(mr.payload->>'workContent','')) = trim(p_detail)
        or trim(coalesce(mr.payload->>'actionContent','')) = trim(p_detail)
      )
    order by mr.updated_at desc nulls last
    limit 1;
  end if;

  -- 4. 날짜 + 출처 + 담당자로 보조 검색
  if v_record_id is null and p_record_date is not null then
    select mr.record_id, mr.module, 'date_source_manager'
    into v_record_id, v_module, v_match
    from public.module_records mr
    where mr.company_code = p_company_code
      and mr.module in ('maintenance_task','maintenance_legacy')
      and mr.canceled = false
      and mr.record_date = p_record_date
      and (
        coalesce(trim(p_source),'') = ''
        or trim(coalesce(mr.payload->>'source','')) = trim(p_source)
        or trim(coalesce(mr.payload->>'taskSource','')) = trim(p_source)
      )
      and (
        coalesce(trim(p_manager),'') = ''
        or trim(coalesce(mr.payload->>'manager','')) = trim(p_manager)
        or trim(coalesce(mr.payload->>'assignee','')) = trim(p_manager)
        or trim(coalesce(mr.payload->>'worker','')) = trim(p_manager)
      )
    order by mr.updated_at desc nulls last
    limit 1;
  end if;

  if v_record_id is null then
    return;
  end if;

  update public.module_records
  set canceled = true,
      status = 'deleted',
      updated_at = now()
  where company_code = p_company_code
    and module = v_module
    and record_id = v_record_id
    and canceled = false;

  if not found then
    return;
  end if;

  deleted_record_id := v_record_id;
  deleted_module := v_module;
  matched_by := v_match;
  return next;
end;
$$;

grant execute on function public.delete_maintenance_task_by_identity(
  text,text[],date,text,text,text,text,text
) to authenticated;

select 'maintenance task + legacy delete ready' as status;
