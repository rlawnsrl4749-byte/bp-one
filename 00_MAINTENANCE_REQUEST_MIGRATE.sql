
-- 기존에 잘못 저장된 생산팀 요청을 maintenance_task로 이전

insert into public.module_records (
  company_code,
  module,
  record_id,
  record_date,
  year_month,
  status,
  party_code,
  item_code,
  payload,
  revision,
  canceled,
  created_by,
  updated_by,
  updated_at
)
select
  company_code,
  'maintenance_task',
  record_id,
  record_date,
  year_month,
  '접수',
  party_code,
  item_code,
  jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(
          coalesce(payload,'{}'::jsonb),
          '{sourceType}',
          '"PRODUCTION_REQUEST"'::jsonb,
          true
        ),
        '{source}',
        '"생산팀 요청"'::jsonb,
        true
      ),
      '{status}',
      '"접수"'::jsonb,
      true
    ),
    '{recordId}',
    to_jsonb(record_id),
    true
  ),
  greatest(coalesce(revision,1),1),
  false,
  created_by,
  updated_by,
  now()
from public.module_records
where module='maintenance_request'
  and canceled=false
on conflict (company_code,module,record_id)
do update set
  record_date=excluded.record_date,
  year_month=excluded.year_month,
  status='접수',
  payload=excluded.payload,
  canceled=false,
  updated_at=now();

delete from public.module_records
where module='maintenance_request';

select
  company_code,
  count(*) as request_count
from public.module_records
where module='maintenance_task'
  and payload->>'sourceType'='PRODUCTION_REQUEST'
  and canceled=false
group by company_code
order by company_code;
