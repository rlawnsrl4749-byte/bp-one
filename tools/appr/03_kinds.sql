-- 휴가를 근태(연차 · 반차 · 조퇴 · 외출 · 연장 · 특근 등)로 넓히고, 지출결의를 사전 승인 · 사후 정산으로 나눔 (2026-12-30 팀장 요청)
alter table appr.doc drop constraint doc_kind_check;
alter table appr.doc add constraint doc_kind_check check(kind in ('휴가','근태','지출결의','기안'));
create or replace function public.appr_submit(p_company text, p_kind text, p_body jsonb, p_files jsonb, p_approvers uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.profiles:=appr.me(); d_id bigint; b jsonb; t text; f jsonb; d1 date; d2 date; amt numeric; t1 time; t2 time;
begin
  if not p_company=any(appr.companies(p)) then raise exception '소속 회사를 확인해 주세요.'; end if;
  if p_kind='근태' then
    t:=p_body->>'type'; d1:=nullif(p_body->>'from','')::date; t1:=nullif(p_body->>'t1','')::time; t2:=nullif(p_body->>'t2','')::time;
    if t is null or t not in ('연차','오전 반차','오후 반차','조퇴','외출','연장','특근','병가','경조','기타') then raise exception '근태 종류를 골라 주세요.'; end if;
    if t in ('연차','병가','경조','기타') then d2:=nullif(p_body->>'to','')::date; else d2:=d1; end if;
    if d1 is null or d2 is null then raise exception '날짜를 골라 주세요.'; end if;
    if d2<d1 then raise exception '종료일이 시작일보다 빠릅니다.'; end if;
    b:=jsonb_build_object('type',t,'from',d1,'to',d2,'why',appr.need(p_body->>'why','사유',500));
    if t='조퇴' then
      if t1 is null then raise exception '나가는 시각을 골라 주세요.'; end if;
      b:=b||jsonb_build_object('t1',to_char(t1,'HH24:MI'));
    elsif t in ('외출','연장','특근') then
      if t1 is null or t2 is null or t1=t2 then raise exception '시작과 종료 시각을 골라 주세요.'; end if;
      -- 연장 · 특근은 자정을 넘길 수 있음
      if t='외출' and t2<t1 then raise exception '돌아오는 시각이 나가는 시각보다 빠릅니다.'; end if;
      b:=b||jsonb_build_object('t1',to_char(t1,'HH24:MI'),'t2',to_char(t2,'HH24:MI'));
    end if;
  elsif p_kind='지출결의' then
    if coalesce(p_body->>'stage','') not in ('사전 승인','사후 정산') then raise exception '사전 승인과 사후 정산 중에서 골라 주세요.'; end if;
    d1:=nullif(p_body->>'day','')::date; if d1 is null then raise exception '날짜를 골라 주세요.'; end if;
    if coalesce(p_body->>'amount','')!~'^[0-9]{1,12}$' then raise exception '금액은 숫자만 넣어 주세요.'; end if;
    amt:=(p_body->>'amount')::numeric; if amt<=0 then raise exception '금액을 확인해 주세요.'; end if;
    t:=appr.need(p_body->>'title','내용',100);
    b:=jsonb_build_object('stage',p_body->>'stage','day',d1,'amount',amt,'title',t,'payee',left(btrim(coalesce(p_body->>'payee','')),100),'note',left(btrim(coalesce(p_body->>'note','')),1000));
    t:='['||(p_body->>'stage')||'] '||t;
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
