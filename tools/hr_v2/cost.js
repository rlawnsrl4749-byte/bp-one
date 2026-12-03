function hrv1Hours(model,code,months){
  const totals=Object.fromEntries(HRV1_TYPES.map(type=>[type,0]));
  months.forEach(month=>{const record=model.monthly[month]&&model.monthly[month][code]||{};HRV1_TYPES.forEach(type=>totals[type]+=hrv1Sum(record[type]));});
  return totals;
}
/* 월별로 그달 시급을 적용해 합산. 근태 유급·파견 규칙은 model.v2From(2026-12) 이후 달부터 적용 */
function hrv1CostRow(model,employee,months){
  const code=employee.code,rates=model.rates,v2From=model.v2From||'2026-12';
  const out={hours:Object.fromEntries(HRV1_TYPES.map(type=>[type,0])),netBaseHours:0,paidLeaveHours:0,allowanceMonths:0,base:0,over:0,night:0,special:0,specialOver:0,deduction:0,paidLeave:0,allowance:0};
  months.forEach(month=>{
    const record=model.monthly[month]&&model.monthly[month][code]||null;
    const inRoster=hrv1Roster(model,month).includes(code);
    if(!record&&!inRoster)return;
    const wage=hrv1WageFor(model,code,month),hourly=Number(wage.hourly)||0;
    if(record){
      const rec=Object.fromEntries(HRV1_TYPES.map(type=>[type,record[type]||{}])),stats=hrv1RecordStats(model,rec),v2=month>=v2From;
      HRV1_TYPES.forEach(type=>out.hours[type]+=hrv1Sum(rec[type]));
      let baseHours=Math.max(0,stats.rawBase-stats.shortLeave),specialHours=stats.special;
      if(v2&&model.dispatchPaid===false){baseHours=Math.max(0,baseHours-stats.dispatchBase);specialHours=Math.max(0,specialHours-stats.dispatchSpecial);}
      out.netBaseHours+=baseHours;
      out.base+=baseHours*hourly;
      out.over+=stats.over*hourly*(Number(rates.over)||0);
      out.night+=stats.night*hourly*(Number(rates.night)||0);
      out.special+=specialHours*hourly*(Number(rates.special)||0);
      out.specialOver+=stats.specialOver*hourly*(Number(rates.specialOver)||0);
      out.deduction+=stats.shortLeave*hourly;
      if(v2){out.paidLeaveHours+=stats.paidLeaveHours;out.paidLeave+=stats.paidLeaveHours*hourly;}
    }
    if(inRoster){out.allowanceMonths++;out.allowance+=['meal','transport','position','other'].reduce((sum,key)=>sum+(Number(wage[key])||0),0);}
  });
  out.hourlyTotal=out.base+out.over+out.night+out.special+out.specialOver+out.paidLeave;
  out.total=out.hourlyTotal+out.allowance;
  const lastMonth=months[months.length-1]||todayStr().slice(0,7);
  out.wage=hrv1WageFor(model,code,lastMonth);
  return out;
}
async function renderHrCostV1(main){
  hrv1EnsureStyle();
  const cfg=await hrv1LoadConfig(),model=hrv1Model(cfg);state.hrCostMode=state.hrCostMode||'month';state.hrCostMonth=state.hrCostMonth||state.hrMonth||todayStr().slice(0,7);state.hrCostYear=state.hrCostYear||String(new Date().getFullYear());state.hrCostSearch=state.hrCostSearch||'';
  const monthMode=state.hrCostMode==='month';
  const months=monthMode?[state.hrCostMonth]:Object.keys(model.monthly).filter(month=>month.startsWith(state.hrCostYear+'-')).sort(),label=monthMode?`${state.hrCostMonth.replace('-','년 ')}월`:`${state.hrCostYear}년`;
  const closed=monthMode&&hrv1IsClosed(model,state.hrCostMonth),editable=monthMode&&!closed;
  const rosterCodes=new Set(months.flatMap(month=>hrv1Roster(model,month)));
  const list=model.employees.filter(employee=>(monthMode?hrv1Roster(model,state.hrCostMonth).includes(employee.code):rosterCodes.has(employee.code))&&(!state.hrCostSearch||`${employee.code} ${employee.name}`.toLowerCase().includes(state.hrCostSearch.toLowerCase())));
  const prevMonth=monthMode?hrv1PrevMonth(state.hrCostMonth):'';
  const rows=list.map(employee=>{const row=hrv1CostRow(model,employee,months);if(monthMode){const prev=hrv1CostRow(model,employee,[prevMonth]).total;row.prev=prev;}return Object.assign({employee},row);});
  let totalHours=0,hourlyTotal=0,allowanceTotal=0,grand=0,prevGrand=0,paidLeaveHours=0;
  rows.forEach(row=>{totalHours+=row.netBaseHours+row.hours.연장+row.hours.심야+row.hours.특근+row.hours.특근잔업;paidLeaveHours+=row.paidLeaveHours;hourlyTotal+=row.hourlyTotal;allowanceTotal+=row.allowance;grand+=row.total;prevGrand+=row.prev||0;});
  const minWage=Number(model.minWage)||0;
  const diffText=(now,prev)=>{if(!prev)return now?'신규':'-';const rate=(now-prev)/prev*100;return `${rate>0?'▲':rate<0?'▼':'—'} ${Math.abs(rate).toFixed(1)}%`;};
  const paidKeys=['연차','반차','병가','경조'];
  const since=entry=>entry&&entry.from&&entry.from!=='2000-01'?`${entry.from} ~`:'처음부터';
  main.innerHTML=`<div class="topbar"><div><h1>인건비 계산</h1><div class="hint">근무시간·근태와 직원별 시급·고정수당으로 월별·연도별 예상 인건비를 계산합니다.</div></div><div class="actions"><span id="hrv1DirtyBadge" class="hrv2-dirty" ${hrv1Dirty?'':'hidden'}>저장 안 된 변경 있음</span><button class="btn" id="hrv1SaveCost">시급·수당 저장</button></div></div>${hrv1Tabs('인건비계산')}
  <div class="card"><div class="filter-toolbar hrv1-toolbar"><label>조회 구분<select id="hrv1CostMode"><option value="month" ${monthMode?'selected':''}>월별 조회</option><option value="year" ${!monthMode?'selected':''}>연도별 조회</option></select></label>${monthMode?`<label>조회 월<input id="hrv1CostPeriod" type="month" value="${state.hrCostMonth}"></label>`:`<label>조회 연도<select id="hrv1CostPeriod">${Array.from({length:6},(_,index)=>String(new Date().getFullYear()-index)).map(year=>`<option ${year===state.hrCostYear?'selected':''}>${year}</option>`).join('')}</select></label>`}<label>직원 검색<input id="hrv1CostSearch" value="${maintEsc(state.hrCostSearch)}" placeholder="성명·사번"></label><button class="btn ghost" id="hrv1CostSearchBtn">조회</button><div class="hrv1-toolbar-spacer"></div>${closed?'<span class="hrv2-closed locked">🔒 마감된 달 · 시급 수정 불가</span>':''}</div></div>
  <div class="hrv1-kpis"><div><span>조회 직원</span><b>${list.length}명</b><small>${label}</small></div><div><span>총 근무시간</span><b>${fmtNum(totalHours,1)} H</b><small>유급휴가 ${fmtNum(paidLeaveHours,1)} H 별도</small></div><div><span>시간급 계산액</span><b>${Math.round(hourlyTotal).toLocaleString()}원</b><small>배수·차감·유급휴가 반영</small></div><div><span>고정·기타수당</span><b>${Math.round(allowanceTotal).toLocaleString()}원</b><small>월 수당 합계</small></div><div><span>예상 인건비</span><b>${Math.round(grand).toLocaleString()}원</b><small>${monthMode?`전월 대비 ${diffText(grand,prevGrand)}`:'급여 확정 전 예상치'}</small></div></div>
  <div class="card"><div class="section-head"><h2><span class="dot"></span>계산 설정</h2><span class="hint">회사 기준에 맞게 조정하세요. 근태 유급·파견 기준은 ${model.v2From||'2026-12'}월부터 적용됩니다.</span></div><div class="hrv1-rate-grid">${[['over','연장 배수'],['night','심야 추가 배수'],['special','특근 배수'],['specialOver','특근잔업 배수']].map(([key,title])=>`<label>${title}<input data-hr-rate="${key}" type="number" step="0.1" min="0" value="${model.rates[key]}"></label>`).join('')}</div>
  <div class="hrv2-paid-grid" style="margin-top:12px">${paidKeys.map(key=>{const item=HRV1_STATUS_BY_NAME[key];return `<label>${`<span class="hrv2-chip" style="background:${item.bg};color:${item.fg}">${key}</span>`} 1일 유급시간<input data-hr-paid="${key}" type="number" step="0.5" min="0" value="${Number(model.paidHours[key])||0}"></label>`;}).join('')}<label>최저시급 경고 기준(원)<input id="hrv1MinWage" type="number" step="10" min="0" value="${minWage||''}" placeholder="미설정"></label><label style="flex-direction:row;align-items:center;gap:8px;font-weight:700"><input id="hrv1DispatchPaid" type="checkbox" ${model.dispatchPaid!==false?'checked':''} style="width:18px;height:18px">파견 근무시간을 인건비에 포함</label></div></div>
  <div class="card"><div class="section-head"><h2><span class="dot"></span>${label} 직원별 인건비</h2><span class="hint">4대보험·세금·퇴직금·주휴수당 제외 · 시급은 적용 시작월 기준${monthMode?'':' · 연도별 조회에서는 시급 수정 불가'}</span></div><div class="mobile-scroll-hint">↔ 표를 좌우로 밀어 계산액과 수당을 확인하세요.</div><div class="table-scroll hrv1-table-shell"><table class="hrv1-cost-table"><thead><tr><th>No.</th><th>성명</th><th>시급</th><th>적용 시작</th><th>기본H</th><th>연장H</th><th>심야H</th><th>특근H</th><th>특근잔업H</th><th>조퇴 등H</th><th>유급휴가H</th><th>기본급</th><th>연장수당</th><th>심야수당</th><th>특근수당</th><th>특근잔업</th><th>유급휴가</th><th>식대(월)</th><th>교통비(월)</th><th>직책수당(월)</th><th>기타수당(월)</th><th>예상 합계</th>${monthMode?'<th>전월 대비</th>':''}</tr></thead><tbody>${rows.map((row,index)=>{const low=minWage&&(+row.wage.hourly||0)>0&&(+row.wage.hourly||0)<minWage;return `<tr><td>${index+1}</td><td class="name"><b>${maintEsc(row.employee.name||'(이름 없음)')}</b><small>${row.employee.code}</small></td><td><input data-hr-wage="${row.employee.code}|hourly" value="${(+row.wage.hourly||0).toLocaleString()}" ${editable?'':'disabled'} style="${low?'border:2px solid #e5484d;':''}">${low?'<small style="color:#b42318;font-weight:700">최저시급 미만</small>':''}</td><td><button class="btn ghost" data-hr-wage-history="${row.employee.code}" style="height:28px;padding:0 8px;font-size:12px">${since(row.wage)}</button></td><td>${fmtNum(row.netBaseHours,1)}</td><td>${fmtNum(row.hours.연장,1)}</td><td>${fmtNum(row.hours.심야,1)}</td><td>${fmtNum(row.hours.특근,1)}</td><td>${fmtNum(row.hours.특근잔업,1)}</td><td>${fmtNum(row.hours['조퇴/외출/지각'],1)}</td><td style="color:#1d4ed8;font-weight:700">${fmtNum(row.paidLeaveHours,1)}</td><td class="money">${Math.round(row.base).toLocaleString()}원</td><td class="money">${Math.round(row.over).toLocaleString()}원</td><td class="money">${Math.round(row.night).toLocaleString()}원</td><td class="money">${Math.round(row.special).toLocaleString()}원</td><td class="money">${Math.round(row.specialOver).toLocaleString()}원</td><td class="money" style="color:#1d4ed8">${Math.round(row.paidLeave).toLocaleString()}원</td>${['meal','transport','position','other'].map(key=>`<td><input data-hr-wage="${row.employee.code}|${key}" value="${(+row.wage[key]||0).toLocaleString()}" ${editable?'':'disabled'}></td>`).join('')}<td class="money total"><b>${Math.round(row.total).toLocaleString()}원</b>${!monthMode?`<small>수당 ${row.allowanceMonths}개월</small>`:''}</td>${monthMode?`<td style="font-weight:700;color:${(row.total-(row.prev||0))>0?'#b42318':'#1d4ed8'}">${diffText(row.total,row.prev||0)}</td>`:''}</tr>`;}).join('')||`<tr><td colspan="23" class="empty-state">조회할 근무현황이 없습니다.</td></tr>`}</tbody></table></div><div class="maint-card-note" style="margin-top:12px"><strong>계산 안내</strong>기본시간과 기본급은 조퇴/외출/지각 시간을 먼저 제외한 순근무시간 기준입니다. 연장·심야·특근·특근잔업은 설정배수를 적용합니다. 연차·반차 등 근태 유급시간과 파견 포함 여부는 ${model.v2From||'2026-12'}월 근무분부터 반영되며, 그 이전 달은 기존 방식 그대로 계산합니다. 시급을 바꾸면 조회한 달부터 적용되고 이전 달 인건비는 바뀌지 않습니다.</div></div>`;
  hrv1WireTabs(main);
  document.getElementById('hrv1CostMode').onchange=event=>{state.hrCostMode=event.target.value;render();};
  document.getElementById('hrv1CostPeriod').onchange=event=>{if(state.hrCostMode==='month')state.hrCostMonth=event.target.value;else state.hrCostYear=event.target.value;render();};
  document.getElementById('hrv1CostSearchBtn').onclick=()=>{state.hrCostSearch=document.getElementById('hrv1CostSearch').value.trim();render();};
  main.querySelectorAll('[data-hr-rate]').forEach(input=>input.oninput=()=>{model.rates[input.dataset.hrRate]=Number(input.value)||0;});
  main.querySelectorAll('[data-hr-paid]').forEach(input=>input.oninput=()=>{model.paidHours[input.dataset.hrPaid]=Number(input.value)||0;});
  document.getElementById('hrv1MinWage').oninput=event=>{model.minWage=Number(event.target.value)||0;};
  document.getElementById('hrv1DispatchPaid').onchange=event=>{model.dispatchPaid=event.target.checked;hrv1MarkDirty();};
  main.querySelectorAll('[data-hr-wage]').forEach(input=>input.oninput=()=>{if(!editable)return;const[code,key]=input.dataset.hrWage.split('|');hrv1SetWage(model,code,state.hrCostMonth,key,Number(input.value.replace(/,/g,''))||0);});
  main.querySelectorAll('[data-hr-wage-history]').forEach(button=>button.onclick=()=>{const code=button.dataset.hrWageHistory,employee=model.employees.find(item=>item.code===code),history=(model.wageHistory[code]||[]).slice().sort((a,b)=>a.from<b.from?-1:1);alert(`${employee&&employee.name||code} 시급·수당 변경 이력\n\n${history.map(entry=>`${entry.from==='2000-01'?'처음부터':entry.from+'부터'} · 시급 ${(+entry.hourly||0).toLocaleString()}원 · 식대 ${(+entry.meal||0).toLocaleString()} · 교통비 ${(+entry.transport||0).toLocaleString()} · 직책 ${(+entry.position||0).toLocaleString()} · 기타 ${(+entry.other||0).toLocaleString()}`).join('\n')||'이력 없음'}\n\n시급을 바꾸려면 월별 조회에서 적용할 달을 고른 뒤 수정하고 저장하세요.`);});
  document.getElementById('hrv1SaveCost').onclick=async()=>{const button=document.getElementById('hrv1SaveCost');button.disabled=true;button.textContent='저장 중...';const saved=await hrv1Save(cfg,model,'직원별 시급·수당과 계산 설정을 저장했습니다.');if(!saved&&document.body.contains(button)){button.disabled=false;button.textContent='시급·수당 저장';}};
}
