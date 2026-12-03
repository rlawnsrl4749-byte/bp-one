-- 물류운송 1월·2월 데이터 검산
select
  to_char(record_date, 'YYYY-MM') as year_month,
  count(*) as record_count,
  min(record_date) as first_date,
  max(record_date) as last_date
from public.module_records
where company_code = 'BLUEPINE'
  and module = 'logistics_cost'
  and canceled = false
  and record_date >= date '2026-01-01'
  and record_date < date '2026-03-01'
group by 1
order by 1;

-- 날짜 컬럼과 payload 날짜 누락 여부 확인
select
  count(*) filter (where record_date is null) as missing_record_date,
  count(*) filter (
    where coalesce(payload->>'date','') = ''
  ) as missing_payload_date
from public.module_records
where company_code = 'BLUEPINE'
  and module = 'logistics_cost'
  and canceled = false;
