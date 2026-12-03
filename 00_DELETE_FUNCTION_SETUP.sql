
-- 설비보전 작업을 다양한 식별값으로 찾아 안전 삭제
create or replace function public.delete_maintenance_task_by_identity(
  p_company_code text,
  p_identifiers text[] default '{}',
  p_record_date date default null,
  p_title text default null,
  p_equipment_id text default null
)
returns table (
  deleted_record_id text,
  matched_by text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_record_id text;
  v_match text;
begin
  -- 1. 실제 record_id 또는 payload 내부 식별값으로 찾기
  select mr.record_id,
         case
           when mr.record_id = any(p_identifiers) then 'record_id'
           when coalesce(mr.payload->>'id','') = any(p_identifiers) then 'payload.id'
           when coalesce(mr.payload->>'recordId','') = any(p_identifiers) then 'payload.recordId'
           when coalesce(mr.payload->>'record_id','') = any(p_identifiers) then 'payload.record_id'
           when coalesce(mr.payload->>'taskId','') = any(p_identifiers) then 'payload.taskId'
           else 'identifier'
         end
  into v_record_id, v_match
  from public.module_records mr
  where mr.company_code = p_company_code
    and mr.module = 'maintenance_task'
    and mr.canceled = false
    and (
      mr.record_id = any(p_identifiers)
      or coalesce(mr.payload->>'id','') = any(p_identifiers)
      or coalesce(mr.payload->>'recordId','') = any(p_identifiers)
      or coalesce(mr.payload->>'record_id','') = any(p_identifiers)
      or coalesce(mr.payload->>'taskId','') = any(p_identifiers)
    )
  order by mr.updated_at desc nulls last
  limit 1;

  -- 2. 식별값으로 못 찾으면 날짜 + 제목 + 설비로 찾기
  if v_record_id is null and p_record_date is not null and p_title is not null then
    select mr.record_id, 'date_title_equipment'
    into v_record_id, v_match
    from public.module_records mr
    where mr.company_code = p_company_code
      and mr.module = 'maintenance_task'
      and mr.canceled = false
      and mr.record_date = p_record_date
      and trim(coalesce(mr.payload->>'title','')) = trim(p_title)
      and (
        p_equipment_id is null
        or p_equipment_id = ''
        or coalesce(mr.payload->>'equipmentId','') = p_equipment_id
      )
    order by mr.updated_at desc nulls last
    limit 1;
  end if;

  -- 3. 그래도 못 찾으면 날짜 + 제목만으로 찾기
  if v_record_id is null and p_record_date is not null and p_title is not null then
    select mr.record_id, 'date_title'
    into v_record_id, v_match
    from public.module_records mr
    where mr.company_code = p_company_code
      and mr.module = 'maintenance_task'
      and mr.canceled = false
      and mr.record_date = p_record_date
      and trim(coalesce(mr.payload->>'title','')) = trim(p_title)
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
    and module = 'maintenance_task'
    and record_id = v_record_id
    and canceled = false;

  if not found then
    return;
  end if;

  deleted_record_id := v_record_id;
  matched_by := v_match;
  return next;
end;
$$;

grant execute on function public.delete_maintenance_task_by_identity(
  text,text[],date,text,text
) to authenticated;

select 'maintenance delete function ready' as status;
