-- 결재 · 공지 · 회의 일정 (시험판). 기존 업무 표는 바꾸지 않음. 되돌리기: 99_rollback.sql
create schema if not exists appr;
revoke all on schema appr from public;

create table appr.approver(company_code text not null, step int not null check(step between 1 and 4), profile_id uuid not null, primary key(company_code,step));
create table appr.poster(company_code text not null, profile_id uuid not null, primary key(company_code,profile_id));
create table appr.doc(
  id bigint generated always as identity primary key, company_code text not null, kind text not null check(kind in ('휴가','지출결의','기안')),
  title text not null, body jsonb not null, drafter uuid not null, drafter_name text not null, drafter_dept text not null default '',
  status text not null default '진행중' check(status in ('진행중','승인','반려','취소')), cur_step int, created_at timestamptz not null default now(), done_at timestamptz);
create table appr.step(
  doc_id bigint not null references appr.doc(id), step int not null, profile_id uuid not null, name text not null,
  state text not null default '대기' check(state in ('대기','승인','반려')), acted_at timestamptz, reason text, primary key(doc_id,step));
create table appr.file(id uuid primary key default gen_random_uuid(), doc_id bigint not null references appr.doc(id), name text not null, path text not null unique, mime text not null, size bigint not null);
create table appr.meeting(id bigint generated always as identity primary key, company_code text not null, day date not null, at time not null, title text not null, place text not null default '', created_by uuid not null, created_at timestamptz not null default now(), deleted_at timestamptz);
create table appr.meeting_check(meeting_id bigint not null references appr.meeting(id), profile_id uuid not null, at timestamptz not null default now(), primary key(meeting_id,profile_id));
create table appr.notice(id bigint generated always as identity primary key, company_code text not null, title text not null, body text not null, created_by uuid not null, author text not null, created_at timestamptz not null default now(), deleted_at timestamptz);
create table appr.notice_read(notice_id bigint not null references appr.notice(id), profile_id uuid not null, at timestamptz not null default now(), primary key(notice_id,profile_id));
create table appr.log(id bigint generated always as identity primary key, at timestamptz not null default now(), profile_id uuid not null, name text not null, action text not null, target text not null, detail jsonb);
create index on appr.doc(drafter); create index on appr.step(profile_id,state); create index on appr.file(doc_id); create index on appr.meeting(day);

alter table appr.approver enable row level security; alter table appr.poster enable row level security; alter table appr.doc enable row level security;
alter table appr.step enable row level security; alter table appr.file enable row level security; alter table appr.meeting enable row level security;
alter table appr.meeting_check enable row level security; alter table appr.notice enable row level security; alter table appr.notice_read enable row level security; alter table appr.log enable row level security;
revoke all on all tables in schema appr from public;

-- 끝난 문서와 기록은 수정 · 삭제 금지
create function appr.guard() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='DELETE' or tg_table_name in ('log','file') then raise exception '결재 기록은 수정하거나 지울 수 없습니다.'; end if;
  if tg_table_name='doc' then
    if old.status<>'진행중' then raise exception '끝난 문서는 수정할 수 없습니다.'; end if;
    if (new.company_code,new.kind,new.title,new.body,new.drafter,new.drafter_name,new.created_at) is distinct from (old.company_code,old.kind,old.title,old.body,old.drafter,old.drafter_name,old.created_at) then raise exception '올린 문서의 내용은 수정할 수 없습니다.'; end if;
  end if;
  if tg_table_name='step' then
    if old.state<>'대기' then raise exception '처리한 결재는 수정할 수 없습니다.'; end if;
  end if;
  return new;
end $$;
create trigger doc_guard before update or delete on appr.doc for each row execute function appr.guard();
create trigger step_guard before update or delete on appr.step for each row execute function appr.guard();
create trigger file_guard before update or delete on appr.file for each row execute function appr.guard();
create trigger log_guard before update or delete on appr.log for each row execute function appr.guard();

-- 로그인한 승인 사용자 확인
create function appr.me() returns public.profiles language plpgsql stable security definer set search_path='' as $$
declare p public.profiles;
begin
  select * into p from public.profiles x where x.auth_user_id=auth.uid() and x.status='approved' limit 1;
  if p.id is null then raise exception '로그인이 필요합니다.' using errcode='28000'; end if;
  return p;
end $$;
create function appr.companies(p public.profiles) returns text[] language sql stable set search_path='' as $$
  select case when p.role in ('super_admin','executive') then array['BLUEPINE','PINEFROZEN']
    else coalesce((select array_agg(c.company_code order by c.company_code) from public.profile_companies c where c.profile_id=p.id and c.company_code in ('BLUEPINE','PINEFROZEN')),'{}') end $$;
-- ALL(양사 공통)은 두 회사 모두 등록 권한이 있어야 함
create function appr.can_post(p public.profiles, p_company text) returns boolean language sql stable set search_path='' as $$
  select p_company in ('BLUEPINE','PINEFROZEN','ALL') and (p.role='super_admin' or case when p_company='ALL'
    then (select count(*)=2 from appr.poster t where t.profile_id=p.id) else exists(select 1 from appr.poster t where t.profile_id=p.id and t.company_code=p_company) end) $$;
create function appr.write_log(p public.profiles, a text, t text, d jsonb default null) returns void language sql set search_path='' as $$
  insert into appr.log(profile_id,name,action,target,detail) values(p.id,p.name,a,t,d) $$;
create function appr.doc_row(d appr.doc) returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',d.id,'company',d.company_code,'kind',d.kind,'title',d.title,'who',d.drafter_name,'dept',d.drafter_dept,'status',d.status,'at',d.created_at) $$;
create function appr.need(v text, label text, n int) returns text language plpgsql immutable set search_path='' as $$
begin
  v:=btrim(coalesce(v,'')); if v='' then raise exception '% 칸을 채워 주세요.',label; end if;
  if length(v)>n then raise exception '%: %자까지 쓸 수 있습니다.',label,n; end if; return v;
end $$;

create function public.appr_load(p_monday date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.profiles:=appr.me(); co text[]:=appr.companies(p);
begin
  return jsonb_build_object(
    'me',jsonb_build_object('uid',p.auth_user_id,'name',p.name,'position',p.position,'companies',to_jsonb(co),'admin',p.role='super_admin',
      'post',(select coalesce(jsonb_agg(c),'[]') from unnest(array['ALL','BLUEPINE','PINEFROZEN']) c where appr.can_post(p,c))),
    'today',(now() at time zone 'Asia/Seoul')::date,
    'todo',(select coalesce(jsonb_agg(appr.doc_row(d) order by d.id),'[]') from appr.doc d join appr.step s on s.doc_id=d.id and s.step=d.cur_step where d.status='진행중' and s.profile_id=p.id),
    'mine',(select coalesce(jsonb_agg(appr.doc_row(d) order by d.id desc),'[]') from (select * from appr.doc x where x.drafter=p.id order by x.id desc limit 100) d),
    'done',(select coalesce(jsonb_agg(appr.doc_row(d) order by d.id desc),'[]') from (select * from appr.doc x where exists(select 1 from appr.step s where s.doc_id=x.id and s.profile_id=p.id and s.state<>'대기') order by x.id desc limit 100) d),
    'meetings',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'company',m.company_code,'day',m.day,'at',to_char(m.at,'HH24:MI'),'title',m.title,'place',m.place,
        'checked',exists(select 1 from appr.meeting_check k where k.meeting_id=m.id and k.profile_id=p.id),'edit',appr.can_post(p,m.company_code),
        'names',case when appr.can_post(p,m.company_code) then (select coalesce(jsonb_agg(q.name order by k.at),'[]') from appr.meeting_check k join public.profiles q on q.id=k.profile_id where k.meeting_id=m.id) end) order by m.day,m.at),'[]')
      from appr.meeting m where m.deleted_at is null and m.day between p_monday and p_monday+6 and (m.company_code='ALL' or m.company_code=any(co))),
    'notices',(select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'company',n.company_code,'title',n.title,'body',n.body,'author',n.author,'at',n.created_at,
        'read',exists(select 1 from appr.notice_read r where r.notice_id=n.id and r.profile_id=p.id),'edit',appr.can_post(p,n.company_code)) order by n.id desc),'[]')
      from (select * from appr.notice x where x.deleted_at is null and (x.company_code='ALL' or x.company_code=any(co)) order by x.id desc limit 50) n));
end $$;

create function public.appr_doc(p_id bigint) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.profiles:=appr.me(); d appr.doc;
begin
  select * into d from appr.doc x where x.id=p_id and (x.drafter=p.id or exists(select 1 from appr.step s where s.doc_id=x.id and s.profile_id=p.id));
  if d.id is null then raise exception '볼 수 없는 문서입니다.'; end if;
  return appr.doc_row(d)||jsonb_build_object('body',d.body,
    'steps',(select jsonb_agg(jsonb_build_object('name',s.name,'state',s.state,'at',s.acted_at,'reason',s.reason,'now',d.status='진행중' and s.step=d.cur_step) order by s.step) from appr.step s where s.doc_id=d.id),
    'files',(select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'size',f.size)),'[]') from appr.file f where f.doc_id=d.id),
    'canDecide',d.status='진행중' and exists(select 1 from appr.step s where s.doc_id=d.id and s.step=d.cur_step and s.profile_id=p.id),
    'canCancel',d.status='진행중' and d.drafter=p.id and not exists(select 1 from appr.step s where s.doc_id=d.id and s.state<>'대기'));
end $$;

create function public.appr_file(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.profiles:=appr.me(); r jsonb;
begin
  select jsonb_build_object('name',f.name,'mime',f.mime,'path',f.path) into r from appr.file f join appr.doc d on d.id=f.doc_id
    where f.id=p_id and (d.drafter=p.id or exists(select 1 from appr.step s where s.doc_id=d.id and s.profile_id=p.id));
  if r is null then raise exception '볼 수 없는 파일입니다.'; end if; return r;
end $$;
-- 파일 보관함 권한: 올릴 때는 본인 폴더만, 볼 때는 올린 사람과 결재자만
create function public.appr_file_put(p_path text) returns boolean language sql stable security definer set search_path='' as $$
  select split_part(p_path,'/',1)=auth.uid()::text and exists(select 1 from public.profiles p where p.auth_user_id=auth.uid() and p.status='approved') $$;
create function public.appr_file_get(p_path text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles p where p.auth_user_id=auth.uid() and p.status='approved' and (split_part(p_path,'/',1)=auth.uid()::text
    or exists(select 1 from appr.file f join appr.step s on s.doc_id=f.doc_id where f.path=p_path and s.profile_id=p.id))) $$;

create function public.appr_submit(p_company text, p_kind text, p_body jsonb, p_files jsonb default '[]') returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.profiles:=appr.me(); d_id bigint; b jsonb; t text; f jsonb; d1 date; d2 date; amt numeric;
begin
  if not p_company=any(appr.companies(p)) then raise exception '소속 회사를 확인해 주세요.'; end if;
  if p_kind='휴가' then
    d1:=nullif(p_body->>'from','')::date; d2:=nullif(p_body->>'to','')::date;
    if d1 is null or d2 is null then raise exception '날짜를 골라 주세요.'; end if;
    if d2<d1 then raise exception '종료일이 시작일보다 빠릅니다.'; end if;
    t:=p_body->>'type'; if t is null or t not in ('연차','오전 반차','오후 반차','병가','경조','기타') then raise exception '휴가 종류를 골라 주세요.'; end if;
    if t like '%반차' and d1<>d2 then raise exception '반차는 하루만 고를 수 있습니다.'; end if;
    b:=jsonb_build_object('type',t,'from',d1,'to',d2,'why',appr.need(p_body->>'why','사유',500));
  elsif p_kind='지출결의' then
    d1:=nullif(p_body->>'day','')::date; if d1 is null then raise exception '사용일을 골라 주세요.'; end if;
    if coalesce(p_body->>'amount','')!~'^[0-9]{1,12}$' then raise exception '금액은 숫자만 넣어 주세요.'; end if;
    amt:=(p_body->>'amount')::numeric; if amt<=0 then raise exception '금액을 확인해 주세요.'; end if;
    t:=appr.need(p_body->>'title','내용',100);
    b:=jsonb_build_object('day',d1,'amount',amt,'title',t,'payee',left(btrim(coalesce(p_body->>'payee','')),100),'note',left(btrim(coalesce(p_body->>'note','')),1000));
  elsif p_kind='기안' then
    t:=appr.need(p_body->>'title','제목',100); b:=jsonb_build_object('title',t,'text',appr.need(p_body->>'text','내용',5000));
  else raise exception '문서 종류를 확인해 주세요.'; end if;
  if not exists(select 1 from appr.approver a where a.company_code=p_company) then raise exception '결재자가 아직 정해지지 않았습니다. 설정에서 먼저 정해 주세요.'; end if;
  if jsonb_array_length(coalesce(p_files,'[]'))>5 then raise exception '첨부는 5개까지 넣을 수 있습니다.'; end if;
  insert into appr.doc(company_code,kind,title,body,drafter,drafter_name,drafter_dept) values(p_company,p_kind,t,b,p.id,p.name,coalesce(p.dept,'')) returning id into d_id;
  -- 신청자 본인이 결재자인 단계는 건너뜀
  insert into appr.step(doc_id,step,profile_id,name) select d_id,row_number() over(order by a.step),q.id,q.name from appr.approver a join public.profiles q on q.id=a.profile_id and q.status='approved' where a.company_code=p_company and a.profile_id<>p.id;
  if not found then raise exception '본인 외에 결재할 사람이 없습니다. 결재자 설정을 확인해 주세요.'; end if;
  update appr.doc set cur_step=1 where id=d_id;
  for f in select * from jsonb_array_elements(coalesce(p_files,'[]')) loop
    -- 본인이 올린 파일만, 한 문서에만 연결
    insert into appr.file(doc_id,name,path,mime,size) select d_id,appr.need(f->>'name','파일 이름',200),o.name,coalesce(o.metadata->>'mimetype',''),coalesce((o.metadata->>'size')::bigint,0)
      from storage.objects o where o.bucket_id='appr-files' and o.name=f->>'path' and split_part(o.name,'/',1)=auth.uid()::text;
    if not found then raise exception '첨부 파일이 저장되지 않았습니다. 다시 올려 주세요.'; end if;
  end loop;
  perform appr.write_log(p,'상신','doc:'||d_id,null);
  return jsonb_build_object('id',d_id);
exception when unique_violation then raise exception '이미 다른 문서에 쓴 첨부입니다. 다시 올려 주세요.';
end $$;

create function public.appr_decide(p_id bigint, p_ok boolean, p_reason text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.profiles:=appr.me(); d appr.doc; nxt int; why text;
begin
  if p_ok is null then raise exception '승인 또는 반려를 골라 주세요.'; end if;
  select * into d from appr.doc x where x.id=p_id for update;
  if d.id is null or d.status<>'진행중' or not exists(select 1 from appr.step s where s.doc_id=d.id and s.step=d.cur_step and s.profile_id=p.id) then raise exception '지금 결재할 수 없는 문서입니다. 새로 고친 뒤 확인해 주세요.'; end if;
  if not p_ok then why:=appr.need(p_reason,'반려 사유',500); end if;
  update appr.step set state=case when p_ok then '승인' else '반려' end, acted_at=now(), reason=why where doc_id=d.id and step=d.cur_step;
  select min(s.step) into nxt from appr.step s where s.doc_id=d.id and s.step>d.cur_step;
  if not p_ok then update appr.doc set status='반려',done_at=now() where id=d.id;
  elsif nxt is null then update appr.doc set status='승인',done_at=now() where id=d.id;
  else update appr.doc set cur_step=nxt where id=d.id; end if;
  perform appr.write_log(p,case when p_ok then '승인' else '반려' end,'doc:'||d.id,jsonb_build_object('step',d.cur_step));
  return public.appr_doc(p_id);
end $$;

create function public.appr_cancel(p_id bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.profiles:=appr.me(); d appr.doc;
begin
  select * into d from appr.doc x where x.id=p_id and x.drafter=p.id for update;
  if d.id is null or d.status<>'진행중' or exists(select 1 from appr.step s where s.doc_id=d.id and s.state<>'대기') then raise exception '이미 결재가 시작되어 취소할 수 없습니다.'; end if;
  update appr.doc set status='취소',done_at=now() where id=d.id;
  perform appr.write_log(p,'취소','doc:'||d.id); return public.appr_doc(p_id);
end $$;

create function public.appr_post(p_kind text, p_company text, p_body jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.profiles:=appr.me(); n bigint;
begin
  if not coalesce(appr.can_post(p,p_company),false) then raise exception '등록 권한이 없습니다.'; end if;
  if p_kind='회의' then
    if coalesce(p_body->>'day','')='' or coalesce(p_body->>'at','')='' then raise exception '날짜와 시간을 골라 주세요.'; end if;
    insert into appr.meeting(company_code,day,at,title,place,created_by) values(p_company,(p_body->>'day')::date,(p_body->>'at')::time,appr.need(p_body->>'title','회의명',100),left(btrim(coalesce(p_body->>'place','')),100),p.id) returning id into n;
  elsif p_kind='공지' then
    insert into appr.notice(company_code,title,body,created_by,author) values(p_company,appr.need(p_body->>'title','제목',100),appr.need(p_body->>'body','내용',5000),p.id,p.name) returning id into n;
  else raise exception '등록 종류를 확인해 주세요.'; end if;
  perform appr.write_log(p,p_kind||' 등록',n::text); return jsonb_build_object('id',n);
end $$;

create function public.appr_remove(p_kind text, p_id bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.profiles:=appr.me();
begin
  if p_kind='회의' then update appr.meeting m set deleted_at=now() where m.id=p_id and m.deleted_at is null and appr.can_post(p,m.company_code);
  elsif p_kind='공지' then update appr.notice m set deleted_at=now() where m.id=p_id and m.deleted_at is null and appr.can_post(p,m.company_code);
  else raise exception '종류를 확인해 주세요.'; end if;
  if not found then raise exception '내릴 수 없습니다.'; end if;
  perform appr.write_log(p,p_kind||' 내림',p_id::text); return '{"ok":true}';
end $$;

create function public.appr_mark(p_kind text, p_id bigint, p_on boolean default true) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.profiles:=appr.me(); c text;
begin
  if p_kind='회의' then select company_code into c from appr.meeting where id=p_id and deleted_at is null; else select company_code into c from appr.notice where id=p_id and deleted_at is null; end if;
  if c is null or not (c='ALL' or c=any(appr.companies(p))) then raise exception '볼 수 없는 글입니다.'; end if;
  if p_kind='회의' then
    if p_on then insert into appr.meeting_check(meeting_id,profile_id) values(p_id,p.id) on conflict do nothing; else delete from appr.meeting_check where meeting_id=p_id and profile_id=p.id; end if;
  else insert into appr.notice_read(notice_id,profile_id) values(p_id,p.id) on conflict do nothing; end if;
  return '{"ok":true}';
end $$;

create function public.appr_settings(p_company text default null, p_approvers uuid[] default null, p_posters uuid[] default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.profiles:=appr.me();
begin
  if p.role is distinct from 'super_admin' then raise exception '통합관리자만 설정할 수 있습니다.'; end if;
  if p_company is not null then
    if p_company not in ('BLUEPINE','PINEFROZEN') then raise exception '회사를 확인해 주세요.'; end if;
    if coalesce(array_length(p_approvers,1),0) not between 1 and 4 then raise exception '결재자는 1명에서 4명까지 정할 수 있습니다.'; end if;
    if (select count(distinct q.id) from public.profiles q where q.id=any(p_approvers) and q.status='approved')<>array_length(p_approvers,1) then raise exception '같은 사람을 두 번 고르거나 없는 사람을 고를 수 없습니다.'; end if;
    delete from appr.approver where company_code=p_company;
    insert into appr.approver select p_company,u.n,u.id from unnest(p_approvers) with ordinality u(id,n);
    delete from appr.poster where company_code=p_company;
    insert into appr.poster select p_company,q.id from public.profiles q where q.id=any(coalesce(p_posters,'{}')) and q.status='approved';
    perform appr.write_log(p,'설정',p_company,jsonb_build_object('approvers',p_approvers,'posters',p_posters));
  end if;
  return jsonb_build_object('used',(select coalesce(sum((o.metadata->>'size')::bigint),0) from storage.objects o),'people',(select jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'position',q.position,'dept',q.dept,'companies',to_jsonb(appr.companies(q))) order by q.name) from public.profiles q where q.status='approved'),
    'approvers',(select coalesce(jsonb_object_agg(x.c,x.a),'{}') from (select company_code c,jsonb_agg(profile_id order by step) a from appr.approver group by 1) x),
    'posters',(select coalesce(jsonb_object_agg(x.c,x.a),'{}') from (select company_code c,jsonb_agg(profile_id) a from appr.poster group by 1) x));
end $$;

-- 결재 첨부 전용 비공개 보관함. 수정 · 삭제 권한은 아무에게도 주지 않음
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('appr-files','appr-files',false,10485760,
  array['image/jpeg','image/png','application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/x-hwp','application/hwp+zip']);
create policy "appr files put" on storage.objects for insert to authenticated with check(bucket_id='appr-files' and public.appr_file_put(name));
create policy "appr files get" on storage.objects for select to authenticated using(bucket_id='appr-files' and public.appr_file_get(name));

-- 로그인 사용자만 실행 (비로그인 실행 차단)
revoke all on all functions in schema appr from public;
do $$ declare f record; begin
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'appr\_%' loop
    execute format('revoke all on function %s from public, anon',f.s); execute format('grant execute on function %s to authenticated',f.s);
  end loop; end $$;
