select module,
       count(*) filter (where canceled=false) as active_count,
       count(*) filter (where canceled=true) as deleted_count,
       min(record_date) as first_date,
       max(record_date) as last_date
from public.module_records
where company_code='BLUEPINE'
  and module in ('maintenance_task','maintenance_equipment','maintenance_plan','maintenance_legacy')
group by module
order by module;

select module,record_id,count(*)
from public.module_records
where company_code='BLUEPINE'
  and module in ('maintenance_task','maintenance_equipment','maintenance_plan')
group by module,record_id
having count(*)>1;
