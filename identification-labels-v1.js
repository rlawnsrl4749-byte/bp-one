/* BP ONE identification labels. Read-only: never save production or inventory. */
(function(root){
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function validDate(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y,m,d]=value.split('-').map(Number);
    return y>=1900 && y<=9999 && m>=1 && m<=12 && d>=1 && d<=new Date(Date.UTC(y,m,0)).getUTCDate();
  }
  function barcode(company,code,date){
    if(typeof company!=='string' || !company.trim() || typeof code!=='string' || !code.trim() || !validDate(date)) throw Error('품목 고정 코드와 올바른 제조일자가 필요합니다.');
    const payload=['BP1',encodeURIComponent(company),encodeURIComponent(code),date.replaceAll('-','')].join('|');
    if(payload.length>60) throw Error('품목 코드가 너무 길어 스캔 가능한 QR 코드를 만들 수 없습니다. 관리자에게 문의해 주세요.');
    return payload;
  }
  function integer(value,label,max){
    if(!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value)>max) throw Error(`${label}은 1~${max.toLocaleString()} 사이의 정수로 입력해 주세요.`);
    return Number(value);
  }
  function batch(input,item,company){
    const start=integer(input.start,'시작 순번',999999),count=integer(input.count,'발행 팔레트 수',200);
    if(start+count-1>999999) throw Error('마지막 순번은 999,999 이하여야 합니다.');
    const prefix=String(input.prefix||'').trim();
    if(prefix.length>16 || /[\r\n]/.test(prefix)) throw Error('표시 접두어는 한 줄, 16자 이내로 입력해 주세요.');
    const payload=barcode(company,item.code,input.date);
    return Array.from({length:count},(_,i)=>({item:{...item},date:input.date,payload,sequence:prefix?`${prefix}-${start+i}`:String(start+i),line:input.line||''}));
  }
  function lineFor(item,cfg,groupKey){
    const settings=cfg.productionLaborSettings||{},group=typeof groupKey==='function'?groupKey(item):item.weight;
    const code=settings.groups?.[group]?.lineCode;
    return (settings.lines||[]).find(line=>line.code===code)||null;
  }
  function pages(rows,companyName){return rows.map(row=>root.BpPrintLayout.labelPage(row,companyName)).join('');}
  function documentHtml(rows,companyName){return root.BpPrintLayout.documentHtml(rows.map(row=>root.BpPrintLayout.labelPage(row,companyName)),'BP ONE QR 식별표');}
  function checkLayout(doc){
    const sheets=[...doc.querySelectorAll('.label-sheet')];
    if(!sheets.length)throw Error('식별표 레이아웃을 확인할 수 없습니다.');
    if(sheets.some(el=>el.scrollHeight>el.clientHeight+2||el.scrollWidth>el.clientWidth+2))throw Error('긴 품목명·라인명 등으로 A4 범위를 초과했습니다. 내용을 자르지 않았으며 인쇄를 차단했습니다. 관리자에게 표시서식 조정을 요청해 주세요.');
  }
  async function renderLabels(main,runtime){
    if(!runtime||typeof runtime.getUser!=='function'){main.textContent='화면 연결정보가 없습니다. 관리자에게 문의해 주세요.';return;}

    const company=runtime.getCompany(),userKey=runtime.getUser()?.id||runtime.getUser()?.username;
    const allowed=()=>runtime.getUser() && runtime.isSessionValidated() && (runtime.isAdmin()||runtime.getUser().perms?.prod) && runtime.getCompany()===company && (runtime.getUser().id||runtime.getUser().username)===userKey;
    if(!allowed()){main.textContent='식별표 생성 권한이 없습니다.';return;}
    main.innerHTML='<div class="card">최신 품목정보를 불러오는 중...</div>';
    let c;
    try{c=await runtime.ensureCache(true);if(!c.labelItemsVerified)throw Error('서버에 저장된 품목 고정 코드를 확인할 수 없습니다. 기초데이터 설정을 확인해 주세요.');}
    catch(e){if(main.isConnected)main.innerHTML=`<div class="card" role="alert">${esc(e.message)}<p>새로고침 후 다시 열어 주세요.</p></div>`;return;}
    if(!allowed() || !main.isConnected || runtime.getView()!=='식별표생성')return;
    const cfg=c.config;
    if(!Array.isArray(cfg?.items) || cfg.items.some(m=>!m || typeof m.code!=='string' || !m.code.trim())){main.innerHTML='<div class="card" role="alert">품목 고정 코드가 누락되었습니다. 기초데이터 설정을 확인해 주세요.</div>';return;}
    if(new Set(cfg.items.map(m=>m.code)).size!==cfg.items.length){main.innerHTML='<div class="card" role="alert">중복된 품목 코드가 있습니다. 기초데이터 설정을 확인해 주세요.</div>';return;}
    const items=cfg.items.filter(m=>m.active!==false && m.name);
    const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    main.innerHTML=`<style>.id-label-form{display:flex;flex-wrap:wrap;gap:16px}.id-label-form label{display:flex;flex-direction:column;gap:7px;min-width:160px}.id-label-form input,.id-label-form select{min-height:42px}.id-label-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}.id-label-frame{width:100%;height:780px;border:1px solid #cbd5e1;background:#e8edf4}.id-label-error{color:var(--bad,#bd2020);margin:12px 0}.id-label-info{margin:14px 0;line-height:1.7}</style><h1>식별표 생성</h1><div class="card"><p>최신 BP ONE 품목정보 기준 · A4 세로 1장당 팔레트 1개</p><form id="idLabelForm"><div class="id-label-form"><label>품목<select id="idLabelItem" required><option value="">품목 선택</option>${items.map(m=>`<option value="${esc(m.code)}">${esc(m.name)} · ${esc(m.weight)} (${esc(m.code)})</option>`).join('')}</select></label><label>제조일자<input id="idLabelDate" type="date" min="1900-01-01" max="9999-12-31" required value="${date}"></label><label>표시 접두어<input id="idLabelPrefix" maxlength="16" placeholder="예: 1 (순번 1-1)"></label><label>시작 순번<input id="idLabelStart" type="number" min="1" max="999999" step="1" required value="1"></label><label>발행 팔레트 수<input id="idLabelCount" type="number" min="1" max="200" step="1" required value="10"></label></div><div id="idLabelInfo" class="id-label-info">품목을 선택해 주세요.</div><p>접두어는 현재 작업라인에서 제안하며 자유롭게 수정할 수 있습니다. 인쇄 수량은 생산량·재고에 반영되지 않습니다.</p><div class="id-label-actions"><button class="btn" type="submit">A4 미리보기 생성</button><button class="btn" type="button" id="idLabelPrint" disabled>식별표 인쇄</button><button class="btn ghost" type="button" id="idLabelCancel">미리보기 닫기</button></div><div id="idLabelError" class="id-label-error" role="alert"></div><div id="idLabelSummary" aria-live="polite"></div></form></div><div id="idLabelPreview"></div>`;
    const q=id=>main.querySelector('#'+id),form=q('idLabelForm');let frame=null,printing=false,ready=false;
    const invalidate=()=>{ready=false;q('idLabelPrint').disabled=true;q('idLabelPreview').replaceChildren();frame=null;q('idLabelSummary').textContent='';};
    form.addEventListener('input',()=>{invalidate();q('idLabelError').textContent='';});
    q('idLabelItem').onchange=()=>{invalidate();const item=items.find(m=>m.code===q('idLabelItem').value),line=item&&lineFor(item,cfg,runtime.productionGroupKey);q('idLabelPrefix').value=line?((line.code.match(/(\d+)$/)||[])[1]||''):'';q('idLabelInfo').textContent=item?`현재 작업라인: ${line?.name||'미지정'} · PLT당 ${cfg.palletEa?.[item.name]||item.palletEa||'미설정'} · 박스·패드당 ${cfg.boxEa?.[item.name]||item.boxEa||'미설정'} (접두어는 표시용)`:'품목을 선택해 주세요.';};
    q('idLabelCancel').onclick=invalidate;
    form.onsubmit=event=>{
      event.preventDefault();invalidate();q('idLabelError').textContent='';
      try{
        if(!allowed())throw Error('로그인과 생산관리 권한을 확인해 주세요.');
        const source=items.find(m=>m.code===q('idLabelItem').value);if(!source)throw Error('품목을 선택해 주세요.');
        const item={...source,labelPalletEa:cfg.palletEa?.[source.name]||source.palletEa,labelBoxEa:cfg.boxEa?.[source.name]||source.boxEa};
        const rows=batch({date:q('idLabelDate').value,start:q('idLabelStart').value,count:q('idLabelCount').value,prefix:q('idLabelPrefix').value,line:lineFor(item,cfg,runtime.productionGroupKey)?.name},item,company);
        const html=documentHtml(rows,cfg.companyInfo?.name||company);
        const next=document.createElement('iframe');next.className='id-label-frame';next.title='A4 식별표 인쇄 미리보기';
        next.onload=()=>{const inspect=()=>{if(frame!==next||!main.isConnected||!allowed())return;try{checkLayout(next.contentDocument);ready=true;q('idLabelPrint').disabled=false;}catch(e){ready=false;q('idLabelPrint').disabled=true;q('idLabelError').textContent=e.message;}};if(next.contentDocument?.fonts?.status==='loading')next.contentDocument.fonts.ready.then(inspect);else inspect();next.contentWindow.addEventListener('afterprint',()=>{printing=false;if(main.isConnected)q('idLabelPrint').disabled=!ready;});};
        frame=next;next.srcdoc=html;q('idLabelPreview').replaceChildren(next);
        q('idLabelSummary').textContent=`${rows.length}장 · ${rows[0].sequence} ~ ${rows.at(-1).sequence} · 공통 QR 코드 ${rows[0].payload} · A4 세로 / 배율 100% / 머리글·바닥글 해제`;
      }catch(e){q('idLabelError').textContent=e.message;}
    };
    q('idLabelPrint').onclick=()=>{
      if(printing||!ready||!frame||!allowed())return;
      printing=true;q('idLabelPrint').disabled=true;
      try{checkLayout(frame.contentDocument);frame.contentWindow.focus();frame.contentWindow.print();}
      catch(e){q('idLabelError').textContent='인쇄창을 열 수 없습니다. 미리보기를 다시 생성해 주세요.';}
      finally{printing=false;if(main.isConnected)q('idLabelPrint').disabled=!ready;}
    };
  }
  root.BpIdentificationLabels={checkLayout,barcode,validDate,batch,lineFor,pages,documentHtml,render:renderLabels};
})(typeof window==='undefined'?globalThis:window);
