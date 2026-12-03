
-- 설비보전 삭제 상태 및 기록번호 검증
select
  module,
  count(*) filter (where canceled=false) as active_count,
  count(*) filter (where canceled=true) as deleted_count
from public.module_records
where company_code='BLUEPINE'
  and module in ('maintenance_task','maintenance_equipment','maintenance_plan')
group by module
order by module;

-- record_id 누락 여부
select count(*) as missing_record_id
from public.module_records
where company_code='BLUEPINE'
  and module='maintenance_task'
  and coalesce(record_id,'')='';
