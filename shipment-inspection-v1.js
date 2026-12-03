/* BP ONE shipment inspection: read-only source data, per-user local preferences. */
(function(root){
 'use strict';
 const VERSION=1,MIN_DATE='2026-07-01',ROWS_PER_PAGE=10;
 const EXCLUDED_GROUPS=new Set(['ED','NB','MADANG']);
 const BLUEPINE_EXCLUDED=new Set(['CH-016','CH-017','CH-018','CH-019','CH-020','CH-021','CH-023']);
 const CHECKS=[
  ['청결상태(관능, 후각)','적재함 청결 상태는 양호한가.'],
  ['냉동기작동 상태','냉동기 가동상태는 이상이 없는가.'],
  ['차량매연(관능)','차량 매연징후는 없는가.'],
  ['적재함내부 청결상태','적재함내부(천장, 바닥, 벽면) 청결상태는 양호한가.'],
  ['출하전실, 거미줄, 바닥위생상태','출하전실 곤충퇴적물, 바닥 이물, 비산먼지는 없는가.'],
  ['방충방서유입경로','출하후 스피드 도어는 밀폐되어 있는가.'],
  ['제품포장상태확인','포장이 오손되거나 파손된 제품은 없는가.'],
  ['누진먼지','박스외관 누적된 먼지는 없는가.'],
  ['차량 냉동기 작동','차량 냉동기 작동은 이상없는가.'],
  ['적재함 문의 밀폐상태','적재함 문의 밀폐상태는 양호한가.'],
  ['적재 간격','적재함 상단 40cm 이상, 후미 20cm 이상 이격되어 있는가.'],
  ['온도기록장치 작동','온도 기록장치는 작동하는가.']
 ];
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const drafts=new Map(),renderTokens=new WeakMap();
 function koreaToday(now=new Date()){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
 function dateValid(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v||''))return false;const [y,m,d]=v.split('-').map(Number);return y>=1900&&y<=9999&&m>=1&&m<=12&&d>=1&&d<=new Date(Date.UTC(y,m,0)).getUTCDate();}
 function identity(company,user){const id=user?.id||user?.username;if(!company||!id)throw Error('회사와 사용자 식별정보를 확인할 수 없습니다.');return JSON.stringify([String(company),String(id)]);}
 function settingsKey(company,user){return 'bp_shipment_inspection_v1:'+identity(company,user);}
 function shortText(v,label,max=30){const text=String(v??'').trim();if(text.length>max||/[\r\n]/.test(text))throw Error(`${label}: 한 줄 ${max}자 이내로 입력해 주세요.`);return text;}
 function temperature(v){const text=String(v??'').trim();if(!text)return '';if(!/^-?\d+(?:\.\d)?$/.test(text))throw Error('예냉온도는 ℃ 숫자(소수 한 자리)로 입력해 주세요.');const n=Number(text);if(n < -60||n>50)throw Error('예냉온도 입력 범위는 -60~50 ℃입니다. 적합 판정 기준이 아닌 입력 오류 확인 범위입니다.');return String(n);}
 function normalizeDefaults(v={}){return {frozen:shortText(v.frozen,'동결상태',20),driver:shortText(v.driver,'운전자 확인',20),temperature:temperature(v.temperature)};}
 function readSettings(storage,company,user){const raw=storage.getItem(settingsKey(company,user));if(!raw)return {version:VERSION,defaults:normalizeDefaults(),centerCodes:null,openingDate:''};const s=JSON.parse(raw);if(s.version!==VERSION)throw Error('저장된 점검표 설정 버전을 확인해 주세요.');return {version:VERSION,openingDate:root.BpShipmentFifo.baselineDate(s.openingDate),defaults:normalizeDefaults(s.defaults),centerCodes:Array.isArray(s.centerCodes)?s.centerCodes.filter(v=>typeof v==='string'):null};}
 function saveSettings(storage,company,user,value){const clean={version:VERSION,openingDate:root.BpShipmentFifo.baselineDate(value.openingDate),defaults:normalizeDefaults(value.defaults),centerCodes:Array.isArray(value.centerCodes)?[...new Set(value.centerCodes.map(String))]:null};storage.setItem(settingsKey(company,user),JSON.stringify(clean));return clean;}
 function centers(cfg,company){
  const channels=cfg.channelDefs||[],maps=cfg.logisticsAllocationSettings?.channelMappings||[];
  const eligible=[];const seen=new Set();
  for(const map of maps){
   if(!map||map.active===false||!map.channelCode||!map.centerCode||!map.centerName||EXCLUDED_GROUPS.has(map.groupCode)||(company==='BLUEPINE'&&BLUEPINE_EXCLUDED.has(String(map.channelCode))))continue;
   const matches=channels.filter(c=>c.code===map.channelCode&&c.active!==false);
   if(matches.length!==1)continue;
   if(seen.has(map.channelCode))throw Error('출력 대상 센터 매핑이 중복되었습니다. 관리자에게 확인해 주세요.');seen.add(map.channelCode);
   eligible.push({channelCode:String(map.channelCode),centerCode:String(map.centerCode),centerName:String(map.centerName),groupCode:String(map.groupCode||''),channelName:String(matches[0].name||''),defaultSelected:['CU','EMART','SSG'].includes(map.groupCode)&&!(company==='BLUEPINE'&&map.channelCode==='CH-006')});
  }
  return eligible;
 }
 function selectedCodes(settings,list){return settings.centerCodes===null?list.filter(c=>c.defaultSelected).map(c=>c.channelCode):settings.centerCodes.filter(code=>list.some(c=>c.channelCode===code));}
 function sourceRows(cache,date,company,codes,today=koreaToday()){
  if(!dateValid(date)||date<MIN_DATE||date>today)throw Error('2026-07-01부터 오늘까지의 기존 출고일을 선택해 주세요.');
  const cfg=cache.config,record=cache.byDate?.[date];if(!record)throw Error('선택한 날짜의 기존 자료가 없습니다.');
  const items=cfg.items||[];
  if(new Set(items.map(i=>i.code)).size!==items.length)throw Error('품목 고정 코드가 중복되었습니다.');
  const targets=centers(cfg,company).filter(c=>codes.includes(c.channelCode));
  const result=new Map(),warnings=[];
  for(const out of record.outItems||[]){
   const matches=items.filter(i=>out.itemCode?i.code===out.itemCode:i.name===out.name);
   const item=matches.length===1?matches[0]:null;
   for(const center of targets){
    if(!out.channels&&(cfg.channelDefs||[]).filter(c=>c.name===center.channelName).length!==1){warnings.push('출고 거래처명이 중복되어 코드 연결을 확인할 수 없는 행을 제외했습니다.');continue;}
    const raw=out.channels?out.channels[center.channelCode]:out[center.channelName];if(raw===undefined||raw===null||raw==='')continue;
    const qty=Number(raw);if(!['number','string'].includes(typeof raw)||!Number.isFinite(qty)||qty<0){warnings.push('음수 또는 잘못된 출고수량을 제외했습니다. 해당 출고자료를 확인해 주세요.');continue;}if(qty===0)continue;
    const itemCode=String(item?.code||out.itemCode||out.name||'');if(!itemCode){warnings.push('품목을 식별할 수 없는 출고행을 제외했습니다.');continue;}
    const id=JSON.stringify([date,center.channelCode,itemCode]);
    const pallet=Number(cfg.palletEa?.[item?.name]||item?.palletEa||0),box=Number(cfg.boxEa?.[item?.name]||item?.boxEa||0);
    const pack=box>0&&pallet>0&&Number.isInteger(pallet/box)?`${box}×${pallet/box}/PLT`:'';
    const row=result.get(id)||{id,date,...center,itemCode,itemName:String(item?.name||out.name||out.itemCode),qty:0,unit:item?.productionUnit||'EA',spec:[item?.weight||'',pack].filter(Boolean).join(' / '),manufactureDate:'',manufactureStatus:'unknown'};
    row.qty+=qty;result.set(id,row);if(!item)warnings.push('일부 품목의 마스터 연결이 불명확하여 규격을 공란으로 표시합니다.');
   }
  }
  return {rows:[...result.values()].sort((a,b)=>a.channelCode.localeCompare(b.channelCode)||a.itemCode.localeCompare(b.itemCode)),warnings:[...new Set(warnings)]};
 }
 function field(value='',source='manual'){return {value,source,confirmed:false};}
 function freshRow(defaults){return {frozen:field(defaults.frozen,'default'),driver:field(defaults.driver,'default'),temperature:field(defaults.temperature,'default'),plate:'',manufactureDate:'',manufactureConfirmed:false};}
 function newDraft(){return {checks:Array(12).fill(''),rows:{},author:'',inspectionDate:'',deviation:{time:'',detail:'',action:'',completed:''}};}
 function mergeDraft(draft,rows,defaults){for(const row of rows)if(!draft.rows[row.id])draft.rows[row.id]=freshRow(defaults);return draft;}
 function setAllChecks(draft,value){if(!['','O'].includes(value))throw Error('잘못된 일괄 점검값입니다.');draft.checks=Array(12).fill(value);}
 function editField(row,key,value){if(!['frozen','driver','temperature'].includes(key))throw Error('지원하지 않는 입력입니다.');row[key]=field(key==='temperature'?temperature(value):shortText(value,key==='driver'?'운전자 확인':'동결상태',20));}
 function applyDefaults(draft,rows,defaults){const clean=normalizeDefaults(defaults);for(const row of rows){const edit=draft.rows[row.id];for(const k of ['frozen','driver','temperature'])edit[k]=field(clean[k],'default');}}
 function paginate(rows,draft){return root.BpPrintLayout.inspectionLayout(rows,CHECKS,draft).map(p=>p.rows);}
 function printDocument(rows,draft,date){
  if(!rows.length)throw Error('출력할 등록센터 출고내역이 없습니다.');
  if(!dateValid(date)||date<MIN_DATE)throw Error('출고일자를 확인해 주세요.');
  if(draft.inspectionDate&&!dateValid(draft.inspectionDate))throw Error('점검일자를 확인해 주세요.');
  if(!Array.isArray(draft.checks)||draft.checks.length!==12||draft.checks.some(v=>!['','O','X'].includes(v)))throw Error('점검결과를 확인해 주세요.');
  for(const r of rows){const e=draft.rows[r.id];if(!e)throw Error('점검표 입력행을 확인해 주세요.');temperature(e.temperature?.value);
   if(e.manufactureConfirmed&&e.manufactureDate&&(!dateValid(e.manufactureDate)||e.manufactureDate>date))throw Error('실제 확인한 제조일은 출고일 이전이어야 합니다.');
   if(r.fifo?.date&&(!dateValid(r.fifo.date)||r.fifo.date>date))throw Error('제조일자자를 확인해 주세요.');
  }
  return root.BpPrintLayout.documentHtml(root.BpPrintLayout.inspectionPages(rows,draft,date,CHECKS),'차량 위생 및 출하검사 점검표');
 }
 function checkPrintLayout(doc){const pages=[...doc.querySelectorAll('.inspection-sheet')];if(!pages.length)throw Error('점검표 페이지를 확인할 수 없습니다.');if(pages.some(p=>p.scrollHeight>1047||(p.clientWidth&&p.scrollWidth>p.clientWidth+2)))throw Error('A4 높이를 초과하거나 가로 내용이 넘칩니다. 입력값 또는 표시서식을 조정해 주세요.');}
 function canView(user,validated,admin){return !!(user&&validated&&(admin||(user.perms?.shipView!==undefined?user.perms.shipView:true)));}
 async function render(main,runtime){
    if(!runtime||typeof runtime.getUser!=='function'){main.textContent='화면 연결정보가 없습니다. 관리자에게 문의해 주세요.';return;}

  if(!canView(runtime.getUser(),runtime.isSessionValidated(),runtime.isAdmin())){main.textContent='출고 조회 권한이 없습니다.';return;}
  const company=runtime.getCompany(),token={};let userKey;try{userKey=identity(company,runtime.getUser());}catch(e){main.textContent=e.message;return;}renderTokens.set(main,token);
  const allowed=()=>canView(runtime.getUser(),runtime.isSessionValidated(),runtime.isAdmin())&&!!(runtime.getUser()?.id||runtime.getUser()?.username)&&identity(runtime.getCompany(),runtime.getUser())===userKey;
  const current=()=>main.isConnected&&renderTokens.get(main)===token&&runtime.getView()==='출하검사점검표'&&allowed();
  if(!allowed()){main.textContent='출고 조회 권한이 없습니다.';return;}
  main.innerHTML='<div class="card">기존 출고자료와 등록센터를 불러오는 중...</div>';
  let cacheData,prefs,list,storageError='',returnRows=[],returnsKnown=false;
  try{if(typeof runtime.fetchReturns==='function'){returnRows=await runtime.fetchReturns(true);returnsKnown=true;}}catch(e){storageError='반품이력을 확인할 수 없어 FIFO 결과에 미확인 표시를 남깁니다.';}
  try{cacheData=await runtime.ensureCache(true);list=centers(cacheData.config,company);}catch(e){if(current())main.innerHTML=`<div class="card" role="alert">조회 실패: ${esc(e.message)}<p>기존 자료를 확인한 후 다시 열어 주세요.</p></div>`;return;}
  if(!current())return;
  try{prefs=readSettings(root.localStorage,company,runtime.getUser());}catch(e){prefs={version:VERSION,defaults:normalizeDefaults(),centerCodes:null};storageError='이 브라우저의 설정을 불러오지 못했습니다. 기본값은 공란입니다.';}
  const dates=(cacheData.dates||[]).filter(d=>dateValid(d)&&d>=MIN_DATE&&d<=koreaToday()).sort();
  let fifoResult=null;
  let date=dates.includes(runtime.getDate())?runtime.getDate():dates.at(-1)||'',rows=[],draft,frame=null,ready=false,printing=false,printToken=0;
  function draftFor(){const key=userKey+'|'+date;if(!drafts.has(key))drafts.set(key,newDraft());return drafts.get(key);}
  const q=id=>main.querySelector('#'+id);
  function clearPreview(){printToken++;ready=false;frame=null;if(q('siPrint'))q('siPrint').disabled=true;if(q('siPreview'))q('siPreview').replaceChildren();}
  function error(message){q('siError').textContent=message;}
  main.innerHTML=`<style>.si-grid{display:flex;flex-wrap:wrap;gap:12px}.si-grid label{display:flex;flex-direction:column;gap:5px;min-width:130px}.si-grid input,.si-grid select{min-height:38px}.si-actions{display:flex;gap:9px;flex-wrap:wrap;margin:14px 0}.si-note{line-height:1.6;font-size:13px}.si-editor{overflow:auto}.si-editor table{min-width:1200px;width:100%}.si-editor td{vertical-align:top}.si-editor input{width:130px}.si-editor input[type=checkbox]{width:auto}.si-editor small{display:block;font-size:11px}.si-centers label{display:inline-block;margin:6px 12px 6px 0}.si-checks{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:7px}.si-checks label{display:flex;align-items:center;justify-content:space-between;gap:8px}.si-checks select{min-width:70px}.si-preview-frame{width:100%;height:900px;border:1px solid #aaa}.si-alert{color:var(--bad,#b42318)}</style><h1>차량 위생 및 출하검사 점검표</h1><div class="card"><div class="si-grid"><label>기존 출고일<select id="siDate">${dates.map(d=>`<option ${d===date?'selected':''}>${d}</option>`).join('')}</select></label><label>실제 점검일<input id="siInspectionDate" type="date"></label><label>작성자(서명 아님)<input id="siAuthor" maxlength="20"></label></div><p class="si-note">2026-07-01 이후 기존 출고자료 · 등록센터 코드 기준 · ED / NB / 마당쇠유통 제외<br>생산·매입·전체센터 출고를 순서대로 소진한 FIFO 추정입니다. 당일 입고 후 센터코드 순으로 출고한 것으로 가정합니다. 실제 로트가 확인된 날짜가 아니며 외주 매입일은 제조일과 구분합니다.</p><details><summary>출력 대상 센터 설정</summary><div class="si-centers" id="siCenters">${list.map(c=>`<label><input type="checkbox" data-si-center="${esc(c.channelCode)}" ${selectedCodes(prefs,list).includes(c.channelCode)?'checked':''}>${esc(c.centerName)} (${esc(c.channelCode)})</label>`).join('')||'출력 가능한 등록센터가 없습니다.'}</div><button type="button" class="btn ghost" id="siSaveCenters">선택 센터 저장·적용</button><p class="si-note">현재 회사·사용자·브라우저 전용 출력 설정입니다. 기존 센터마스터는 변경하지 않습니다. 신규 센터는 목록에서 직접 선택해 주세요.</p></details></div><div class="card"><h2>FIFO 추정 기준</h2><label>7월 이전 기초잔량의 사용자 지정 기준일 (선택)<input id="siOpeningDate" type="date" max="2026-06-30" value="${esc(prefs.openingDate||'')}"></label><button type="button" class="btn" id="siSaveFifo">기준일 저장·재계산</button><button type="button" class="btn ghost" id="siResetFifo">기준일 해제·재계산</button><p class="si-note">확인된 7월 이전 생산·매입일은 그대로 보존합니다. 기준일은 출처 미상 기초재고에만 붙이는 사용자 지정 추정값이며 기존 소진 순서를 바꾸지 않습니다. 미입력 기초물량, 실사·월마감 로트불명량, 부족분은 미확정으로 남깁니다. 제외센터도 FIFO 차감에 포함합니다. 같은 날 센터 배분은 실제 순서가 아닌 코드순 가정입니다.</p><p id="siFifoWarnings" class="si-note"></p></div><div class="card"><h2>다음 장·다음 조회에 사용할 기본값</h2><div class="si-grid"><label>동결상태 기본값<input id="siDefaultFrozen" maxlength="20" value="${esc(prefs.defaults.frozen)}"></label><label>운전자 확인 기본값<input id="siDefaultDriver" maxlength="20" value="${esc(prefs.defaults.driver)}"></label><label>예냉온도 기본값 (℃)<input id="siDefaultTemperature" type="number" min="-60" max="50" step="0.1" value="${esc(prefs.defaults.temperature)}"></label></div><div class="si-actions"><button type="button" class="btn" id="siSaveDefaults">기본값 저장</button><button type="button" class="btn ghost" id="siApplyDefaults">현재 행에도 기본값 다시 적용</button></div><p class="si-note">저장한 값은 새 행에 자동 입력됩니다. 기존 행별 수정값은 유지합니다. ‘다시 적용’은 현재 표시 행의 세 값을 덮어쓰고 확인 표시를 해제합니다. 자동 입력값은 기본값·미확인으로 표시하며 서명과 점검완료를 자동 생성하지 않습니다. 온도 범위 -60~50 ℃는 입력 오류 확인용이며 적합 기준이 아닙니다.</p></div><div class="card"><h2>관리 점검 항목</h2><div class="si-actions"><button type="button" class="btn" id="siAllO">실제 확인 후 전체 O</button><button type="button" class="btn ghost" id="siClearChecks">전체 해제</button></div><div class="si-checks" id="siChecks"></div></div><div class="card"><h2>센터별 출하내역</h2><p id="siRowsInfo" class="si-note"></p><div id="siRows" class="si-editor"></div></div><div class="card"><h2>이탈·개선 기록</h2><div class="si-grid"><label>발생시간<input id="siTime" type="time"></label><label>점검기준 이탈내역<input id="siDetail" maxlength="60"></label><label>개선조치 내역<input id="siAction" maxlength="60"></label><label>조치완료시간<input id="siCompleted" type="time"></label></div><p class="si-note">작성·검토·승인, 조치자·확인 서명과 온도기록지는 출력 후 직접 기록·부착합니다.</p><div class="si-actions"><button type="button" class="btn" id="siMakePreview">A4 미리보기 생성</button><button type="button" class="btn" id="siPrint" disabled>점검표 인쇄</button><button type="button" class="btn ghost" id="siClosePreview">미리보기 닫기</button></div><p id="siStatus" aria-live="polite"></p><p id="siError" class="si-alert" role="alert">${esc(storageError)}</p></div><div id="siPreview"></div>`;
  function renderChecks(){q('siChecks').innerHTML=CHECKS.map(([a,b],i)=>`<label title="${esc(b)}">${i+1}. ${esc(a)}<select data-si-check="${i}" aria-label="${esc(a)} 점검결과">${['','O','X'].map(v=>`<option value="${v}" ${draft.checks[i]===v?'selected':''}>${v||'공란'}</option>`).join('')}</select></label>`).join('');q('siChecks').querySelectorAll('[data-si-check]').forEach(el=>el.onchange=()=>{if(!current())return;draft.checks[+el.dataset.siCheck]=el.value;clearPreview();});}
  function renderRows(){
   q('siRows').innerHTML=rows.length?`<table><thead><tr>${['센터 / 품목 / 수량 / 규격','제조일자(실제 확인만)','동결상태','차량번호','운전자 확인','예냉온도 ℃'].map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map((r,i)=>{const e=draft.rows[r.id];return `<tr data-si-row="${i}"><td>${esc(r.centerName)}<br>${esc(r.itemName)} · ${esc(r.qty)} ${esc(r.unit)}<small>${esc(r.spec)}</small></td><td><input data-si-field="manufactureDate" type="date" max="${date}" value="${esc(e.manufactureDate)}"><label><input data-si-confirm="manufacture" type="checkbox" ${e.manufactureConfirmed?'checked':''}>제조일 실제 확인</label><small>${r.fifo?esc((r.fifo.date||'일자불명')+' · '+root.BpShipmentFifo.label(r.fifo)):'미확인 시 출력 공란'}</small></td>${['frozen','plate','driver','temperature'].map(k=>k==='plate'?`<td><input data-si-field="plate" maxlength="20" value="${esc(e.plate)}"></td>`:`<td><input data-si-field="${k}" ${k==='temperature'?'type="number" min="-60" max="50" step="0.1"':'maxlength="20"'} value="${esc(e[k].value)}"><small data-si-source="${k}">${e[k].confirmed?'사용자 확인':e[k].source==='default'?'기본값·미확인':'수기·미확인'}</small><label><input data-si-confirm="${k}" type="checkbox" ${e[k].confirmed?'checked':''}>실제 확인</label></td>`).join('')}</tr>`;}).join('')}</tbody></table>`:'출력 대상 센터의 출고내역이 없습니다.';
   q('siRows').querySelectorAll('[data-si-row]').forEach(tr=>{const r=rows[+tr.dataset.siRow],e=draft.rows[r.id];tr.querySelectorAll('[data-si-field]').forEach(input=>input.oninput=()=>{if(!current())return;clearPreview();const k=input.dataset.siField;try{if(k==='manufactureDate'){e.manufactureDate=input.value;e.manufactureConfirmed=false;tr.querySelector('[data-si-confirm="manufacture"]').checked=false;}else if(k==='plate')e.plate=shortText(input.value,'차량번호',20);else{editField(e,k,input.value);tr.querySelector(`[data-si-confirm="${k}"]`).checked=false;tr.querySelector(`[data-si-source="${k}"]`).textContent='수기·미확인';}input.setCustomValidity('');error('');}catch(err){input.setCustomValidity(err.message);error(err.message);}});tr.querySelectorAll('[data-si-confirm]').forEach(input=>input.onchange=()=>{if(!current())return;clearPreview();const k=input.dataset.siConfirm;if(k==='manufacture'){if(input.checked&&(!dateValid(e.manufactureDate)||e.manufactureDate>date)){input.checked=false;error('출고일 이전의 실제 제조일자를 입력해 주세요.');return;}e.manufactureConfirmed=input.checked;}else{e[k].confirmed=input.checked;tr.querySelector(`[data-si-source="${k}"]`).textContent=input.checked?'사용자 확인':e[k].source==='default'?'기본값·미확인':'수기·미확인';}});});
  }
  function loadDate(){clearPreview();draft=draftFor();let warnings=[];try{const result=sourceRows(cacheData,date,company,selectedCodes(prefs,list));warnings=result.warnings;fifoResult=root.BpShipmentFifo.calculate(cacheData,date,{openingDate:prefs.openingDate,returns:returnRows,returnsKnown});rows=root.BpShipmentFifo.splitRows(result.rows,fifoResult);mergeDraft(draft,rows,prefs.defaults);
    q('siFifoWarnings').textContent=fifoResult.assumption+' '+fifoResult.warnings.join(' / ');
    const hidden=Object.entries(draft.rows).filter(([id,e])=>e.manufactureConfirmed&&!rows.some(r=>r.id===id)).length;
    if(hidden)warnings.push('이전 분할행의 수기확인 '+hidden+'건은 보존했으나 변경된 출고행에 임의 적용하지 않았습니다. 기존 기준으로 되돌려 확인하세요.');error('');}catch(e){rows=[];error(e.message);}q('siInspectionDate').value=draft.inspectionDate||'';q('siAuthor').value=draft.author;for(const [id,k] of [['siTime','time'],['siDetail','detail'],['siAction','action'],['siCompleted','completed']])q(id).value=draft.deviation[k];q('siRowsInfo').textContent=`${rows.length}개 출고행 · ${paginate(rows,draft).length}장 예정. ${warnings.join(' ')}`;q('siStatus').textContent='';renderChecks();renderRows();}
  function guard(fn){return (...args)=>{if(!current())return;return fn(...args);};}
  q('siInspectionDate').oninput=guard(()=>{draft.inspectionDate=q('siInspectionDate').value;clearPreview();});
  const saveFifo=value=>{try{prefs=saveSettings(root.localStorage,company,runtime.getUser(),{...prefs,openingDate:value});q('siOpeningDate').value=prefs.openingDate;loadDate();}catch(e){error(e.message);}};
  q('siSaveFifo').onclick=guard(()=>saveFifo(q('siOpeningDate').value));
  q('siResetFifo').onclick=guard(()=>saveFifo(''));
  q('siDate').onchange=guard(()=>{date=q('siDate').value;loadDate();});
  q('siSaveDefaults').onclick=guard(()=>{try{const defaults=normalizeDefaults({frozen:q('siDefaultFrozen').value,driver:q('siDefaultDriver').value,temperature:q('siDefaultTemperature').value});prefs=saveSettings(root.localStorage,company,runtime.getUser(),{...prefs,defaults});q('siStatus').textContent='기본값을 저장했습니다. 새 행부터 적용하며 현재 행의 수정값은 유지합니다.';error('');}catch(e){error('기본값 저장 실패: '+e.message);}});
  q('siApplyDefaults').onclick=guard(()=>{applyDefaults(draft,rows,prefs.defaults);clearPreview();renderRows();q('siStatus').textContent='현재 행에 저장된 기본값을 다시 적용했습니다. 모두 미확인 상태입니다.';});
  q('siSaveCenters').onclick=guard(()=>{try{const codes=[...q('siCenters').querySelectorAll('[data-si-center]:checked')].map(el=>el.dataset.siCenter);prefs=saveSettings(root.localStorage,company,runtime.getUser(),{...prefs,centerCodes:codes});loadDate();q('siStatus').textContent='출력 대상 센터 설정을 저장했습니다.';}catch(e){error('센터 설정 저장 실패: '+e.message);}});
  q('siAllO').onclick=guard(()=>{setAllChecks(draft,'O');clearPreview();renderChecks();});q('siClearChecks').onclick=guard(()=>{setAllChecks(draft,'');clearPreview();renderChecks();});
  q('siAuthor').oninput=guard(()=>{draft.author=q('siAuthor').value;clearPreview();});for(const [id,k] of [['siTime','time'],['siDetail','detail'],['siAction','action'],['siCompleted','completed']])q(id).oninput=guard(()=>{draft.deviation[k]=q(id).value;clearPreview();});
  q('siClosePreview').onclick=guard(clearPreview);
  q('siMakePreview').onclick=guard(()=>{clearPreview();try{const invalid=[...q('siRows').querySelectorAll('input')].find(el=>!el.checkValidity());if(invalid){invalid.reportValidity();throw Error('잘못된 행 입력을 수정해 주세요.');}const html=printDocument(rows,draft,date),next=document.createElement('iframe'),mine=printToken;next.title='차량 위생 및 출하검사 점검표 A4 미리보기';next.className='si-preview-frame';next.onload=()=>{if(!current()||frame!==next||mine!==printToken)return;const inspect=()=>{if(!current()||frame!==next||mine!==printToken)return;try{checkPrintLayout(next.contentDocument);ready=true;q('siPrint').disabled=false;}catch(e){ready=false;q('siPrint').disabled=true;error(e.message);}};if(next.contentDocument?.fonts?.status==='loading')next.contentDocument.fonts.ready.then(inspect);else inspect();next.contentWindow.addEventListener('afterprint',()=>{printing=false;if(current())q('siPrint').disabled=!ready;});};frame=next;next.srcdoc=html;q('siPreview').replaceChildren(next);q('siStatus').textContent=`${paginate(rows,draft).length}장 · A4 세로 / 배율 100% / 머리글·바닥글 해제. 출력은 작성안·제조일자로 표시하며 상세 출처는 이 화면에 보존합니다. 미리보기와 같은 문서를 인쇄합니다.`;error('');}catch(e){error(e.message);}});
  q('siPrint').onclick=guard(()=>{if(printing||!ready||!frame)return;printing=true;q('siPrint').disabled=true;try{checkPrintLayout(frame.contentDocument);frame.contentWindow.focus();frame.contentWindow.print();}catch(e){error('인쇄창을 열 수 없습니다. 미리보기를 다시 생성해 주세요.');}finally{printing=false;if(current())q('siPrint').disabled=!ready;}});
  loadDate();
 }
 root.BpShipmentInspection={checkPrintLayout,paginate,MIN_DATE,ROWS_PER_PAGE,CHECKS,koreaToday,dateValid,settingsKey,readSettings,saveSettings,normalizeDefaults,temperature,centers,selectedCodes,sourceRows,newDraft,freshRow,mergeDraft,setAllChecks,editField,applyDefaults,printDocument,canView,render};
})(typeof window==='undefined'?globalThis:window);
