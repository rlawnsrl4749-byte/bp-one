/* Additional material issues. No production record or BOM is modified. */
function materialIssueRows(cfg) {
  return (cfg.materialIssues || []).filter(r => !r.canceled && r.companyCode === cfg.materialIssueCompany);
}
function materialIssueCanWrite() {
  return !!currentUser && (isAdminUser() || currentUser.perms?.materialPurchase === true);
}
async function materialIssuePreserveStocktake(configRecord, companyCode, explicitStocktake) {
  // This intent is not an authorization claim. The database checks permissions
  // and atomically preserves OLD checkpoints for unrelated config saves.
  configRecord._materialStocktakeIntent=explicitStocktake===true;
}
function materialIssueValidate(record, cfg, closings, previous) {
  const date = String(record.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date+'T00:00:00Z').toISOString().slice(0,10) !== date) throw Error('올바른 출고일을 입력해주세요.');
  const m = cfg.materials.find(m => m.code === record.materialCode);
  if (!m || m.active === false || m.stockManaged === false) throw Error('재고관리 부자재를 선택해주세요.');
  if (!Number.isFinite(record.qty) || record.qty <= 0) throw Error('출고수량은 0보다 큰 숫자로 입력해주세요.');
  // Current master supports decimal purchase quantities for every base unit.
  // Do not round or convert quantities based on a guessed EA/integer rule.
  if (record.unit !== (m.unit || 'EA')) throw Error('기본 단위가 변경되었습니다. 다시 조회해주세요.');
  for (const d of [date, previous?.date].filter(Boolean)) {
    if (closings.some(c => ['material','inventory'].includes(c.domain) && c.status === 'closed' && c.month >= d.slice(0,7))) throw Error('마감된 기간입니다. 이후 마감까지 해제한 뒤 처리해주세요.');
    if ((cfg.materialStockCheckpoints || []).some(c => c.date >= d)) throw Error('실사 확정 이전 기간입니다. 실사 확정 해제 후 처리해주세요.');
  }
  if (previous?.canceled) throw Error('취소된 출고는 수정할 수 없습니다.');
  return record;
}
async function fetchMaterialIssues(companyCode) {
  const rows = [];
  for (let from = 0;; from += 1000) {
    const {data,error} = await sb.from('module_records').select('record_id,record_date,revision,canceled,payload').eq('company_code',companyCode).eq('module','material_issue').order('record_id').range(from,from+999);
    sbThrow(error,'부자재 추가 출고 조회 실패');
    rows.push(...(data || []).map(r => ({...r.payload,id:r.record_id,date:r.record_date,revision:r.revision,canceled:r.canceled,companyCode})));
    if ((data || []).length < 1000) return rows;
  }
}
const materialIssuePending = new Map();
async function saveMaterialIssue(record, previous, cancel, reason, requestId) {
  const company = activeCompanyCode, user=currentUser, key = company+'|'+record.id;
  if (materialIssuePending.has(key)) return materialIssuePending.get(key);
  const operation = (async () => {
    if (!materialIssueCanWrite()) throw Error('부자재 입력 권한이 없습니다.');
    if (!reason.trim()) throw Error('출고 또는 변경 사유를 입력해주세요.');
    const cfg = await loadConfig(), closings = await fetchMonthClosings(true);
    if (company !== activeCompanyCode || user !== currentUser) throw Error('회사 또는 사용자가 변경되었습니다. 다시 조회해주세요.');
    if (previous && previous.companyCode !== company) throw Error('다른 회사 자료입니다.');
    materialIssueValidate(record,cfg,closings,previous);
    // Dedicated transactional RPC is mandatory. Never fall back to generic upsert/delete.
    const {data,error} = await sb.rpc('save_material_issue_v1', {
      p_company:company,p_id:record.id,p_record:record,p_expected_revision:previous?.revision || 0,
      p_cancel:!!cancel,p_reason:reason.trim(),p_request_id:requestId
    });
    sbThrow(error,'추가 출고 저장 실패 (서버 검증 기능 설치 여부를 확인해주세요)');
    if (!data?.ok || !data.record) throw Error('저장 결과가 불명확합니다. 같은 요청으로 재시도해주세요.');
    if (activeCompanyCode === company) { cache=null; cacheLoadedAt=0; }
    return data;
  })();
  materialIssuePending.set(key,operation);
  try { return await operation; } finally { materialIssuePending.delete(key); }
}
function materialIssueSummaryHtml(cfg, values, title='자동 사용량 · 추가 출고 · 합계') {
  const rows=(cfg.materials||[]).filter(m=>m.stockManaged!==false).map(m=>{
    const v=values[m.code]||{};
    return `<tr><td class="name">${maintEsc(m.name)}</td><td>${maintEsc(m.unit||'EA')}</td><td>${fmtNum(v.autoUsedQty||0)}</td><td>${fmtNum(v.issueQty||0)}</td><td>${fmtNum(v.usedQty||0)}</td><td>${fmtNum(v.autoUsedAmount||0)}</td><td>${fmtNum(v.issueAmount||0)}</td><td>${fmtNum(v.usedAmount||0)}</td></tr>`;
  }).join('');
  return `<div class="card material-issue-summary"><h2>${maintEsc(title)}</h2><p class="hint">추가 출고 원가는 생산품목 LOSS에 배부하지 않고 별도 원가로 집계합니다. 수량은 각 품목 기본 단위입니다.</p><div class="table-scroll"><table class="rep-table"><tr><th>부자재</th><th>단위</th><th>자동 사용량</th><th>추가 출고량</th><th>합계</th><th>자동 사용 원가(원)</th><th>추가 출고 원가(원)</th><th>합계 원가(원)</th></tr>${rows}</table></div></div>`;
}
async function renderMaterialIssue(main) {
  const company=activeCompanyCode,user=currentUser;
  const [cfg,allRecords,purchases,issues]=await Promise.all([loadConfig(),loadAllRecords(),fetchMaterialPurchases(),fetchMaterialIssues(company)]);
  if(company!==activeCompanyCode||user!==currentUser)return;
  cfg.materialIssues=issues;cfg.materialIssueCompany=company;
  if(cache){cache.config.materialIssues=issues;cache.config.materialIssueCompany=company;}
  const date=state.materialIssueDate||todayStr(), month=date.slice(0,7), range=matMonthRange(month);
  const values=materialInventoryValuation(cfg,range.end,allRecords,purchases,range.start);
  const writable=materialIssueCanWrite(),materials=cfg.materials.filter(m=>m.active!==false&&m.stockManaged!==false);
  main.innerHTML=`<div class="topbar"><h1>부자재 출고</h1><label>조회월 <input id="miMonth" type="month" value="${month}"></label></div><div class="card"><p>확정 생산실적의 자동 사용량에 추가로 차감합니다. 생산이 없는 날도 입력할 수 있습니다.</p><form id="miForm"><label>출고일 <input id="miDate" type="date" required value="${date}"></label> <label>부자재 <select id="miCode">${materials.map(m=>`<option value="${maintEsc(m.code)}">${maintEsc(m.name)} (${maintEsc(m.unit||'EA')})</option>`).join('')}</select></label> <label>출고수량 <input id="miQty" type="number" step="any" required min="0" inputmode="decimal"></label> <label>사유 <input id="miReason" required maxlength="500"></label> <button class="btn" id="miSave" ${writable?'':'disabled'}>추가 출고 저장</button> <button class="btn ghost" type="button" id="miReset">새 입력</button><div role="status" id="miStatus"></div></form></div>${materialIssueSummaryHtml(cfg,values,month+' 사용·출고')}<div class="card"><h2>추가 출고 이력</h2><div class="table-scroll"><table class="rep-table"><tr><th>날짜</th><th>부자재</th><th>수량</th><th>단위</th><th>사유</th><th>상태</th><th>작업</th></tr>${issues.filter(r=>r.date.slice(0,7)===month).sort((a,b)=>b.date.localeCompare(a.date)).map(r=>`<tr><td>${maintEsc(r.date)}</td><td>${maintEsc(cfg.materials.find(m=>m.code===r.materialCode)?.name||r.materialCode)}</td><td>${fmtNum(r.qty)}</td><td>${maintEsc(r.unit)}</td><td>${maintEsc(r.reason||'')}</td><td>${r.canceled?'취소':'출고'} · v${r.revision}</td><td>${writable&&!r.canceled?`<button type="button" data-mi-edit="${maintEsc(r.id)}">수정</button> <button type="button" data-mi-cancel="${maintEsc(r.id)}">취소</button>`:''}<details><summary>변경 이력</summary>${(r.history||[]).map(h=>`<p>${maintEsc(h.at)} ${maintEsc(h.actor)} · ${maintEsc(h.action)} · ${maintEsc(h.reason)} (${maintEsc(h.before?.date||'')} / ${maintEsc(h.before?.qty??'')})</p>`).join('')}</details></td></tr>`).join('')}</table></div></div>`;
  const el=id=>main.querySelector('#'+id);let previous=null,id=crypto.randomUUID(),requestId=crypto.randomUUID(),busy=false,uncertain=false;
  const status=text=>{el('miStatus').textContent=text;};
  const lock=value=>{busy=value;main.querySelectorAll('input,select,button').forEach(x=>x.disabled=value);};
  el('miMonth').onchange=e=>{state.materialIssueDate=e.target.value+'-01';render();};
  el('miReset').onclick=()=>{if(uncertain){status('저장 결과 확인을 위해 화면을 새로 조회한 뒤 새 입력을 시작해주세요.');return;}render();};
  main.querySelectorAll('[data-mi-edit]').forEach(b=>b.onclick=()=>{if(uncertain)return;previous=issues.find(r=>r.id===b.dataset.miEdit);id=previous.id;requestId=crypto.randomUUID();el('miDate').value=previous.date;el('miCode').value=previous.materialCode;el('miQty').value=previous.qty;el('miReason').value='';el('miSave').textContent='수정 저장';});
  async function commit(record,cancel,reason){
    if(company!==activeCompanyCode||user!==currentUser){status('회사 또는 사용자가 변경되었습니다. 다시 조회해주세요.');return;}
    if(busy)return;lock(true);status('저장 중…');
    try{await saveMaterialIssue(record,previous,cancel,reason,requestId);if(company===activeCompanyCode)await render();}
    catch(e){uncertain=true;status(e.message+' 입력값은 유지됩니다. 같은 요청을 재시도하거나 새로 조회해 결과를 확인해주세요.');busy=false;el('miSave').disabled=false;el('miSave').textContent='같은 요청 재시도';el('miForm').onsubmit=e=>{e.preventDefault();commit(record,cancel,reason);};el('miReset').disabled=false;el('miReset').textContent='결과 새로 조회';el('miReset').onclick=()=>render();}
  }
  el('miForm').onsubmit=e=>{e.preventDefault();const m=materials.find(m=>m.code===el('miCode').value);commit({id,date:el('miDate').value,materialCode:m?.code,qty:Number(el('miQty').value),unit:m?.unit||'EA'},false,el('miReason').value);};
  main.querySelectorAll('[data-mi-cancel]').forEach(b=>b.onclick=()=>{if(uncertain)return;const reason=prompt('취소 사유 (기록은 보존됩니다)');if(!reason)return;previous=issues.find(r=>r.id===b.dataset.miCancel);requestId=crypto.randomUUID();commit(previous,true,reason);});
}
