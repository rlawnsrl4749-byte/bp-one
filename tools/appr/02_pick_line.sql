-- 결재선을 문서 작성할 때 고름 (2026-12-30 팀장 요청). 설정의 결재자는 처음에 미리 채워지는 기본값
drop function public.appr_submit(text,text,jsonb,jsonb);
create function public.appr_submit(p_company text, p_kind text, p_body jsonb, p_files jsonb, p_approvers uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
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
  if coalesce(array_length(p_approvers,1),0) not between 1 and 4 then raise exception '결재자를 1명에서 4명까지 골라 주세요.'; end if;
  if p.id=any(p_approvers) then raise exception '본인은 결재자로 고를 수 없습니다.'; end if;
  -- 승인된 사용자이고 그 회사 소속인 사람만, 한 번씩만
  if (select count(distinct q.id) from public.profiles q where q.id=any(p_approvers) and q.status='approved' and p_company=any(appr.companies(q)))<>array_length(p_approvers,1) then raise exception '결재자를 다시 골라 주세요. 같은 사람을 두 번 고를 수 없습니다.'; end if;
  if jsonb_array_length(coalesce(p_files,'[]'))>5 then raise exception '첨부는 5개까지 넣을 수 있습니다.'; end if;
  insert into appr.doc(company_code,kind,title,body,drafter,drafter_name,drafter_dept) values(p_company,p_kind,t,b,p.id,p.name,coalesce(p.dept,'')) returning id into d_id;
  insert into appr.step(doc_id,step,profile_id,name) select d_id,u.n,q.id,q.name from unnest(p_approvers) with ordinality u(id,n) join public.profiles q on q.id=u.id;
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

-- 고를 수 있는 사람과 회사별 미리 채움 값(최근에 쓴 결재선, 없으면 기본 결재선)
create function public.appr_people() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.profiles:=appr.me();
begin
  return (select jsonb_object_agg(c,jsonb_build_object(
    'people',(select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'position',q.position,'dept',q.dept) order by q.name),'[]') from public.profiles q where q.status='approved' and q.id<>p.id and c=any(appr.companies(q))),
    'line',coalesce((select jsonb_agg(s.profile_id order by s.step) from appr.step s where s.doc_id=(select max(d.id) from appr.doc d where d.drafter=p.id and d.company_code=c)),
      (select jsonb_agg(a.profile_id order by a.step) from appr.approver a where a.company_code=c and a.profile_id<>p.id),'[]'))) from unnest(appr.companies(p)) c);
end $$;

create or replace function public.appr_settings(p_company text default null, p_approvers uuid[] default null, p_posters uuid[] default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.profiles:=appr.me();
begin
  if p.role is distinct from 'super_admin' then raise exception '통합관리자만 설정할 수 있습니다.'; end if;
  if p_company is not null then
    if p_company not in ('BLUEPINE','PINEFROZEN') then raise exception '회사를 확인해 주세요.'; end if;
    if coalesce(array_length(p_approvers,1),0) >4 then raise exception '결재자는 4명까지 정할 수 있습니다.'; end if;
    if (select count(distinct q.id) from public.profiles q where q.id=any(p_approvers) and q.status='approved')<>coalesce(array_length(p_approvers,1),0) then raise exception '같은 사람을 두 번 고르거나 없는 사람을 고를 수 없습니다.'; end if;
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

revoke all on function public.appr_submit(text,text,jsonb,jsonb,uuid[]), public.appr_people() from public, anon;
grant execute on function public.appr_submit(text,text,jsonb,jsonb,uuid[]), public.appr_people() to authenticated;
