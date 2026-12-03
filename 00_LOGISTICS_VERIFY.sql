select
  to_char(record_date, 'YYYY-MM') as month,
  count(*) as count
from public.module_records
where company_code = 'BLUEPINE'
  and module = 'logistics_cost'
  and record_date >= date '2026-01-01'
  and record_date < date '2026-03-01'
group by 1
order by 1;
