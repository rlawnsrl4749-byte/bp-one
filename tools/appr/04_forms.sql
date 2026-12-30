-- 기본 서식: 기안서 항목, 지출결의서 품목표, 근태 업무 인수자 (2026-12-30 팀장 요청)
create function appr.opt(v text, label text, n int) returns text language plpgsql immutable set search_path='' as $$
begin v:=btrim(coalesce(v,'')); if length(v)>n then raise exception '%: %자까지 쓸 수 있습니다.',label,n; end if; return v; end $$;

-- 편집기 글: 정해진 꾸밈 표시만 허용하고 나머지는 거절
create function appr.rich(v text, needed boolean) returns text language plpgsql immutable set search_path='' as $$
declare rest text;
begin
  v:=coalesce(v,'');
  if length(v)>60000 then raise exception '내용이 너무 깁니다. 나누거나 첨부로 올려 주세요.'; end if;
  rest:=regexp_replace(v,'</?(p|br|b|i|u|s|span|h3|ul|ol|li|table|tbody|tr|td|th)( class="[a-z0-9 -]{1,60}")?( colspan="[0-9]{1,2}")?( rowspan="[0-9]{1,2}")?>|<img data-path="[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png)" class="w-(25|50|75|100)">','','g');
  if rest ~ '[<>]' then raise exception '내용에 쓸 수 없는 꾸밈이 있습니다. 다시 붙여 넣어 주세요.'; end if;
  if btrim(regexp_replace(rest,'&nbsp;|[[:space:]]',' ','g'))='' and v !~ '<img ' then
    if needed then raise exception '내용 칸을 채워 주세요.'; end if; return '';
  end if;
  return v;
end $$;

create function appr.build_body(k text, i jsonb) returns jsonb language plpgsql stable set search_path='' as $$
declare t text; b jsonb; d1 date; d2 date; t1 time; t2 time; x jsonb; L jsonb:='[]'; q numeric; u numeric; total numeric:=0;
begin
  if k='근태' then
    t:=i->>'type'; d1:=nullif(i->>'from','')::date; t1:=nullif(i->>'t1','')::time; t2:=nullif(i->>'t2','')::time;
    if t is null or t not in ('연차','오전 반차','오후 반차','조퇴','외출','연장','특근','병가','경조','기타') then raise exception '근태 종류를 골라 주세요.'; end if;
    if t in ('연차','병가','경조','기타') then d2:=nullif(i->>'to','')::date; else d2:=d1; end if;
    if d1 is null or d2 is null then raise exception '날짜를 골라 주세요.'; end if;
    if d2<d1 then raise exception '종료일이 시작일보다 빠릅니다.'; end if;
    b:=jsonb_build_object('_title',t,'type',t,'from',d1,'to',d2,'why',appr.need(i->>'why','사유',500),'cover',appr.opt(i->>'cover','업무 인수자',50));
    if t='조퇴' then
      if t1 is null then raise exception '나가는 시각을 골라 주세요.'; end if;
      b:=b||jsonb_build_object('t1',to_char(t1,'HH24:MI'));
    elsif t in ('외출','연장','특근') then
      if t1 is null or t2 is null or t1=t2 then raise exception '시작과 종료 시각을 골라 주세요.'; end if;
      -- 연장 · 특근은 자정을 넘길 수 있음
      if t='외출' and t2<t1 then raise exception '돌아오는 시각이 나가는 시각보다 빠릅니다.'; end if;
      b:=b||jsonb_build_object('t1',to_char(t1,'HH24:MI'),'t2',to_char(t2,'HH24:MI'));
    end if;
  elsif k='지출결의' then
    if coalesce(i->>'stage','') not in ('사전 승인','사후 정산') then raise exception '사전 승인과 사후 정산 중에서 골라 주세요.'; end if;
    d1:=nullif(i->>'day','')::date; if d1 is null then raise exception '날짜를 골라 주세요.'; end if;
    t:=appr.need(i->>'title','제목',100);
    if coalesce(jsonb_typeof(i->'items'),'')<>'array' or jsonb_array_length(i->'items') not between 1 and 20 then raise exception '품목을 1개에서 20개까지 적어 주세요.'; end if;
    for x in select * from jsonb_array_elements(i->'items') loop
      if coalesce(x->>'q','')!~'^[0-9]{1,7}([.][0-9]{1,2})?$' or coalesce(x->>'p','')!~'^[0-9]{1,11}$' then raise exception '품목의 수량과 단가는 숫자로 적어 주세요.'; end if;
      q:=(x->>'q')::numeric; u:=(x->>'p')::numeric; if q<=0 or u<=0 then raise exception '품목의 수량과 단가를 확인해 주세요.'; end if;
      L:=L||jsonb_build_array(jsonb_build_object('n',appr.need(x->>'n','품목',100),'q',q,'p',u,'a',round(q*u))); total:=total+round(q*u);
    end loop;
    if coalesce(i->>'method','') not in ('','법인카드','계좌이체','현금','개인카드') then raise exception '결제 방법을 확인해 주세요.'; end if;
    b:=jsonb_build_object('_title','['||(i->>'stage')||'] '||t,'title',t,'stage',i->>'stage','day',d1,'items',L,'amount',total,'payee',appr.opt(i->>'payee','거래처',100),'method',coalesce(i->>'method',''));
  elsif k='기안' then
    t:=appr.need(i->>'title','제목',100);
    b:=jsonb_build_object('_title',t,'title',t);
  else raise exception '문서 종류를 확인해 주세요.'; end if;
  return b||jsonb_build_object('html',appr.rich(i->>'html',k='기안'));
end $$;
revoke all on function appr.opt(text,text,int), appr.build_body(text,jsonb), appr.rich(text,boolean) from public;
alter table appr.file add column inline boolean not null default false; -- 본문 그림

create or replace function public.appr_submit(p_company text, p_kind text, p_body jsonb, p_files jsonb, p_approvers uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.profiles:=appr.me(); d_id bigint; b jsonb; t text; f jsonb;
begin
  if not p_company=any(appr.companies(p)) then raise exception '소속 회사를 확인해 주세요.'; end if;
  b:=appr.build_body(p_kind,p_body); t:=b->>'_title'; b:=b-'_title';
  if coalesce(array_length(p_approvers,1),0) not between 1 and 4 then raise exception '결재자를 1명에서 4명까지 골라 주세요.'; end if;
  if p.id=any(p_approvers) then raise exception '본인은 결재자로 고를 수 없습니다.'; end if;
  -- 승인된 사용자이고 그 회사 소속인 사람만, 한 번씩만
  if (select count(distinct q.id) from public.profiles q where q.id=any(p_approvers) and q.status='approved' and p_company=any(appr.companies(q)))<>array_length(p_approvers,1) then raise exception '결재자를 다시 골라 주세요. 같은 사람을 두 번 고를 수 없습니다.'; end if;
  if jsonb_array_length(coalesce(p_files,'[]'))>15 then raise exception '첨부와 본문 그림이 너무 많습니다.'; end if;
  insert into appr.doc(company_code,kind,title,body,drafter,drafter_name,drafter_dept) values(p_company,p_kind,t,b,p.id,p.name,coalesce(p.dept,'')) returning id into d_id;
  insert into appr.step(doc_id,step,profile_id,name) select d_id,u.n,q.id,q.name from unnest(p_approvers) with ordinality u(id,n) join public.profiles q on q.id=u.id;
  update appr.doc set cur_step=1 where id=d_id;
  for f in select * from jsonb_array_elements(coalesce(p_files,'[]')) loop
    -- 본인이 올린 파일만, 한 문서에만 연결
    insert into appr.file(doc_id,name,path,mime,size,inline) select d_id,appr.need(f->>'name','파일 이름',200),o.name,coalesce(o.metadata->>'mimetype',''),coalesce((o.metadata->>'size')::bigint,0),coalesce((f->>'inline')::boolean,false)
      from storage.objects o where o.bucket_id='appr-files' and o.name=f->>'path' and split_part(o.name,'/',1)=auth.uid()::text;
    if not found then raise exception '첨부 파일이 저장되지 않았습니다. 다시 올려 주세요.'; end if;
  end loop;
  perform appr.write_log(p,'상신','doc:'||d_id,null);
  return jsonb_build_object('id',d_id);
exception when unique_violation then raise exception '이미 다른 문서에 쓴 첨부입니다. 다시 올려 주세요.';
end $$;
create or replace function public.appr_doc(p_id bigint) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.profiles:=appr.me(); d appr.doc;
begin
  select * into d from appr.doc x where x.id=p_id and (x.drafter=p.id or exists(select 1 from appr.step s where s.doc_id=x.id and s.profile_id=p.id));
  if d.id is null then raise exception '볼 수 없는 문서입니다.'; end if;
  return appr.doc_row(d)||jsonb_build_object('body',d.body,
    'steps',(select jsonb_agg(jsonb_build_object('name',s.name,'state',s.state,'at',s.acted_at,'reason',s.reason,'now',d.status='진행중' and s.step=d.cur_step) order by s.step) from appr.step s where s.doc_id=d.id),
    'files',(select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'size',f.size)),'[]') from appr.file f where f.doc_id=d.id and not f.inline),
    'canDecide',d.status='진행중' and exists(select 1 from appr.step s where s.doc_id=d.id and s.step=d.cur_step and s.profile_id=p.id),
    'canCancel',d.status='진행중' and d.drafter=p.id and not exists(select 1 from appr.step s where s.doc_id=d.id and s.state<>'대기'));
end $$;
