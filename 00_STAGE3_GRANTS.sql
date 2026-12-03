-- BP ONE Supabase Stage 3 권한 보완
-- 기존 RLS 정책이 적용된 상태에서 실행합니다.

grant usage on schema public to authenticated;
grant select on public.companies to authenticated;
grant select on public.profiles, public.profile_companies to authenticated;
grant select,insert,update,delete on public.daily_records, public.module_records, public.app_settings, public.attachments, public.monthly_closings to authenticated;
grant select on public.audit_logs to authenticated;
grant execute on function public.current_profile() to authenticated;
grant execute on function public.can_access_company(text) to authenticated;

select username,role,status,auth_user_id from public.profiles where lower(username)='kmv2';
