-- AI 발주 프롬프트 설정 저장용 권한 확인
grant select, insert, update, delete
on table public.module_records
to authenticated;

select company_code, module, record_id
from public.module_records
where module = 'order_ai_settings';
