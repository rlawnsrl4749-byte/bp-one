-- 결재 시험판 전체 삭제 (결재 기록까지 지워짐. 실행 전 백업 필요)
do $$ declare f record; begin
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'appr\_%' loop execute 'drop function '||f.s; end loop; end $$;
drop schema appr cascade;
