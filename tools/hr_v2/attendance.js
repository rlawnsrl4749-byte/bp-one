async function renderHrAttendanceV1(main){
  hrv1EnsureStyle();
  const cfg=await hrv1LoadConfig(),model=hrv1Model(cfg);
  state.hrMonth=state.hrMonth||todayStr().slice(0,7);state.hrSearch=state.hrSearch||'';state.hrExpanded=state.hrExpanded||[];state.hrDept=state.hrDept||'';
  if(!state.hrRange){const today=todayStr();state.hrRange=today.slice(0,7)===(state.hrMonth||today.slice(0,7))?(Number(today.slice(8,10))<=10?'1':Number(today.slice(8,10))<=20?'2':'3'):'all';}
  const month=state.hrMonth,meta=hrv1MonthMeta(month),range=state.hrRange,dayFrom=range==='1'?1:range==='2'?11:range==='3'?21:1,dayTo=range==='1'?10:range==='2'?20:range==='3'?meta.days:meta.days,visibleDays=Array.from({length:dayTo-dayFrom+1},(_,i)=>dayFrom+i),roster=hrv1Roster(model,month),expanded=new Set(state.hrExpanded),closed=hrv1IsClosed(model,month),admin=isAdminUser();
  const depts=[...new Set(model.employees.map(employee=>employee.dept).filter(Boolean))];
  const list=model.employees.filter(employee=>roster.includes(employee.code)&&(!state.hrDept||employee.dept===state.hrDept)&&(!state.hrSearch||`${employee.code} ${employee.name}`.toLowerCase().includes(state.hrSearch.toLowerCase())));
  const totals={base:0,over:0,night:0,special:0,specialOver:0,shortLeave:0,grand:0},statusTotals={},statusPeople={};
  const daily=Array.from({length:meta.days},()=>({people:0,hours:0}));
  list.forEach(employee=>{
    const record=hrv1Record(model,month,employee.code),stats=hrv1RecordStats(model,record);
    ['base','over','night','special','specialOver','shortLeave','grand'].forEach(key=>totals[key]+=stats[key]);
    Object.entries(stats.statusDays).forEach(([name,count])=>{statusTotals[name]=(statusTotals[name]||0)+count;statusPeople[name]=(statusPeople[name]||0)+1;});
    for(let day=1;day<=meta.days;day++){
      const primary=hrv1CellHours(record.기본[day])+hrv1CellHours(record.특근[day]);
      const extra=hrv1CellHours(record.연장[day])+hrv1CellHours(record.심야[day])+hrv1CellHours(record.특근잔업[day]);
      if(primary>0)daily[day-1].people++;
      daily[day-1].hours+=primary+extra;
    }
  });
  const leaveDays=(statusTotals.연차||0)+(statusTotals.반차||0)*0.5;
  const heads=visibleDays.map(day=>{const dow=meta.dow(day),weekend=dow===6?'sat':dow===0?'sun':'',date=`${month}-${String(day).padStart(2,'0')}`,holiday=hrv1Holiday(model,date);return`<th class="hrv1-day-head ${weekend} ${holiday?'holiday':''}" title="${maintEsc(holiday)}"><strong>${day}일</strong><small>${meta.weekday(day)}</small>${holiday?`<em>${maintEsc(holiday)}</em>`:''}</th>`}).join('');
  let body='';
  list.forEach((employee,index)=>{
    const record=hrv1Record(model,month,employee.code),stats=hrv1RecordStats(model,record),{base,over,night,special,specialOver,shortLeave,grand}=stats;
    const cells=visibleDays.map(day=>{const dow=meta.dow(day),date=`${month}-${String(day).padStart(2,'0')}`,holiday=hrv1Holiday(model,date),specialDay=hrv1IsSpecialDay(model,date),primaryType=specialDay?'특근':'기본',value=record[primaryType][day]??'',notes=hrv1DayNotes(record,day,primaryType,specialDay);return`<td><div class="hrv1-day-cell ${dow===0||dow===6?'weekend':''} ${holiday?'holiday':''}" title="${maintEsc(holiday||(dow===6?'토요일':dow===0?'일요일':''))}${specialDay?' · 입력시간은 특근으로 자동 반영':''} · 예: 8, 8+2.5(잔업), 연차, 반차 4, 파견 8"><input data-hr-hour="${employee.code}|${primaryType}|${day}" class="${hrv1StatusClass(value)}" value="${maintEsc(value)}"><small>${notes}</small></div></td>`}).join('');
    const inactive=employee.active==='미사용';
    body+=`<tr class="${inactive?'hrv2-inactive':''}"><td class="hrv1-sticky hrv1-manage"><div class="hrv1-row-actions"><button data-hr-expand="${employee.code}" title="상세">${expanded.has(employee.code)?'−':'＋'}</button></div></td><td class="hrv1-sticky hrv1-no">${index+1}</td><td class="hrv1-sticky hrv1-name" title="${maintEsc(employee.memo||'')}">${maintEsc(employee.name||'(이름 없음)')}${inactive?'<small style="display:block;font-size:10px;color:#8a5a00">미사용</small>':''}</td><td class="hrv1-join">${employee.join||'-'}</td>${cells}<td>${hrv1N(base,1)}</td><td>${hrv1N(over,1)}</td><td>${hrv1N(night,1)}</td><td>${hrv1N(special,1)}</td><td>${hrv1N(specialOver,1)}</td><td>${hrv1N(shortLeave,1)}</td><td><b>${hrv1N(grand,1)}</b></td><td class="hrv2-summary">${maintEsc(hrv1StatusSummary(stats.statusDays))}</td><td class="hrv1-delete-cell"><button data-hr-remove="${employee.code}" class="hrv1-end-delete" title="이달 근무현황에서 제외">삭제</button></td></tr>`;
    if(expanded.has(employee.code))HRV1_TYPES.slice(1).forEach(type=>{const detail=visibleDays.map(day=>{const date=`${month}-${String(day).padStart(2,'0')}`,holiday=hrv1Holiday(model,date);return`<td class="${holiday?'hrv1-holiday-cell':''}" title="${maintEsc(holiday)}"><input data-hr-hour="${employee.code}|${type}|${day}" value="${maintEsc(record[type][day]??'')}"></td>`}).join('');body+=`<tr class="hrv1-detail-row"><td class="hrv1-sticky hrv1-manage"></td><td class="hrv1-sticky hrv1-no"></td><td class="hrv1-detail-label" colspan="2">${maintEsc(type)}</td>${detail}<td colspan="9">${hrv1N(hrv1Sum(record[type]),1)} H</td></tr>`;});
  });
  if(list.length)body+=`<tr class="hrv2-daily"><td class="hrv1-sticky hrv1-manage"></td><td class="hrv1-sticky hrv1-no"></td><td class="hrv1-sticky hrv1-name">일별 합계</td><td class="hrv1-join">인원·시간</td>${visibleDays.map(day=>daily[day-1]).map(item=>`<td>${item.people}명<br><span style="color:#17618f">${hrv1N(item.hours,1)}h</span></td>`).join('')}<td colspan="9" style="text-align:left;padding-left:10px">출근 인원 = 그날 기본·특근 시간이 있는 직원 / 시간 = 모든 근무시간 합계</td></tr>`;
  const available=model.employees.filter(employee=>hrv1Eligible(employee,month)&&!roster.includes(employee.code));
  const legend=HRV1_STATUSES.map(item=>`<span class="hrv2-chip" style="background:${item.bg};color:${item.fg}"><kbd>${item.key}</kbd>${item.name}</span>`).join('');
  main.innerHTML=`<div class="topbar"><div><h1>직원 근무현황</h1><div class="hint">직원 기본정보와 월별 근무시간·근태를 함께 관리합니다.</div></div><div class="actions"><span id="hrv1DirtyBadge" class="hrv2-dirty" ${hrv1Dirty?'':'hidden'}>저장 안 된 변경 있음</span><button class="btn ghost" id="hrv1ExcelAttendance">엑셀 저장</button><button class="btn ghost" id="hrv1PrintAttendance">인쇄</button><button class="btn" id="hrv1SaveAttendance" ${closed?'disabled title="마감된 달입니다"':''}>근무현황 저장</button></div></div>${hrv1Tabs('직원근무현황')}
  <div class="card"><div class="filter-toolbar hrv1-toolbar"><label>기준 월<input id="hrv1Month" type="month" value="${month}"></label><label>부서<select id="hrv1Dept"><option value="">전체</option>${depts.map(dept=>`<option ${state.hrDept===dept?'selected':''}>${maintEsc(dept)}</option>`).join('')}</select></label><label>직원 검색<input id="hrv1Search" value="${maintEsc(state.hrSearch)}" placeholder="성명·사번"></label><button class="btn ghost" id="hrv1SearchBtn">조회</button><div class="hrv1-toolbar-spacer"></div><button class="btn ghost" id="hrv1FillBtn" ${closed?'disabled':''} title="평일 빈칸에 직원별 표준시간을 채웁니다">⚡ 평일 기본시간 채우기</button><select id="hrv1AddEmployee" ${closed?'disabled':''}><option value="">이달 직원 선택</option>${available.map(employee=>`<option value="${employee.code}">${maintEsc(employee.name||'(이름 없음)')} · ${employee.code}</option>`).join('')}</select><button class="btn ghost" id="hrv1AddBtn" ${closed?'disabled':''}>＋ 이달 직원 추가</button><span class="hrv2-closed ${closed?'locked':'open'}">${closed?`🔒 ${meta.month}월 마감`:`● ${meta.month}월 열림`}${admin?` <button class="btn ghost" id="hrv1CloseBtn" style="height:30px;padding:0 10px">${closed?'마감 해제':'마감하기'}</button>`:''}</span></div></div>
  <div class="hrv1-kpis"><div><span>조회 직원</span><b>${list.length}명</b><small>미사용·퇴사 제외</small></div><div><span>기본 근무시간</span><b>${hrv1N(totals.base,1)} H</b><small>조퇴 등 차감 후</small></div><div><span>연장·특근</span><b>${hrv1N(totals.over+totals.night+totals.special+totals.specialOver,1)} H</b><small>연장·심야·특근·특근잔업</small></div><div><span>결근</span><b>${hrv1N(statusTotals.결근||0,0)}일</b><small>${statusPeople.결근||0}명</small></div><div><span>연차·반차</span><b>${hrv1N(leaveDays,1)}일</b><small>파견 ${hrv1N(statusTotals.파견||0,0)}일 · ${statusPeople.파견||0}명</small></div><div><span>총 근무시간</span><b>${hrv1N(totals.grand,1)} H</b><small>조퇴 등 제외</small></div></div>
  <div class="card"><div class="section-head"><h2><span class="dot"></span>${meta.year}년 ${meta.month}월 근무시간 현황</h2><span class="hint">숫자=시간 · 첫 글자만 입력해도 근태로 변환 · 8+2.5 = 기본 8 + 잔업 2.5 · 엑셀에서 복사해 Ctrl+V · 방향키 이동</span></div><div class="hrv2-help"><div class="hrv2-legend"><b>근태 입력</b>${legend}</div><div class="hrv2-howto"><span><b>8</b> 근무시간</span><span><b>8+2.5</b> 기본 + 잔업(주말은 특근 + 특근잔업)</span><span><b>연</b> → 연차 (첫 글자만)</span><span><b>반차 4</b> 구분 + 일한 시간</span><span><b>Ctrl+V</b> 엑셀에서 복사한 칸 붙여넣기</span></div></div><div class="hrv2-range" role="tablist">${[['1','1~10일'],['2','11~20일'],['3',`21~${meta.days}일`],['all','한 달 전체']].map(([key,title])=>`<button type="button" data-hr-range="${key}" class="${range===key?'active':''}">${title}</button>`).join('')}<span>기간을 나눠 보면 좌우로 밀지 않고 입력할 수 있습니다. 합계는 항상 한 달 전체 기준입니다.</span></div><div class="mobile-scroll-hint">↔ 성명까지 고정되며, 입사일·날짜·시간 입력 영역만 좌우로 이동합니다.</div><div class="hrv1-top-scroll" aria-label="근무현황 상단 가로 스크롤"><div></div></div><div class="table-scroll hrv1-table-shell hrv1-attendance-shell"><table class="hrv1-attendance"><thead><tr><th class="hrv1-sticky hrv1-manage">상세</th><th class="hrv1-sticky hrv1-no">No.</th><th class="hrv1-sticky hrv1-name">성명</th><th class="hrv1-join">입사일</th>${heads}<th>기본합계</th><th>연장합계</th><th>심야합계</th><th>특근합계</th><th>특근잔업</th><th>조퇴 등</th><th>총합계</th><th>근태 요약</th><th>삭제</th></tr></thead><tbody>${body||'<tr><td colspan="45" class="empty-state">표시할 직원이 없습니다.</td></tr>'}</tbody></table></div></div>`;
  hrv1WireTabs(main);
  main.querySelectorAll('[data-hr-range]').forEach(button=>button.onclick=()=>{state.hrRange=button.dataset.hrRange;render();});
  main.querySelector('.hrv1-attendance').classList.toggle('hrv2-compact',range!=='all');
  document.getElementById('hrv1Month').onchange=event=>{state.hrMonth=event.target.value;state.hrExpanded=[];hrv1LastServerCheck=0;render();};
  document.getElementById('hrv1Dept').onchange=event=>{state.hrDept=event.target.value;render();};
  document.getElementById('hrv1SearchBtn').onclick=()=>{state.hrSearch=document.getElementById('hrv1Search').value.trim();render();};
  document.getElementById('hrv1AddBtn').onclick=()=>{const code=document.getElementById('hrv1AddEmployee').value;if(!code){toast('추가할 직원을 선택해주세요.');return;}hrv1Unexclude(model,month,code);render();};
  main.querySelectorAll('[data-hr-expand]').forEach(button=>button.onclick=()=>{expanded.has(button.dataset.hrExpand)?expanded.delete(button.dataset.hrExpand):expanded.add(button.dataset.hrExpand);state.hrExpanded=[...expanded];render();});
  main.querySelectorAll('[data-hr-remove]').forEach(button=>button.onclick=()=>{const employee=model.employees.find(item=>item.code===button.dataset.hrRemove);if(closed||!employee||!confirm(`${employee.name||employee.code} 직원을 ${month} 근무현황에서만 제외할까요?`))return;hrv1Exclude(model,month,employee.code);state.hrExpanded=state.hrExpanded.filter(code=>code!==employee.code);render();});
  const setCell=(code,type,day,raw)=>{
    const record=hrv1Record(model,month,code),value=String(raw??'').trim();
    const plus=value.match(/^(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)$/);
    if(plus&&(type==='기본'||type==='특근')){
      record[type][day]=Number(plus[1]);
      record[type==='기본'?'연장':'특근잔업'][day]=Number(plus[2]);
      return 'split';
    }
    if(value===''){delete record[type][day];return 'ok';}
    const normalized=hrv1NormalizeCell(value);
    record[type][day]=normalized;
    return hrv1ParseCell(normalized).known?'ok':'unknown';
  };
  main.querySelectorAll('[data-hr-hour]').forEach(input=>{
    if(closed){input.readOnly=true;input.title='마감된 달입니다';}
    input.oninput=()=>{if(closed)return;const[code,type,day]=input.dataset.hrHour.split('|'),record=hrv1Record(model,month,code),value=input.value.trim();if(value==='')delete record[type][day];else record[type][day]=Number(value)||value;hrv1MarkDirty();main.querySelectorAll('[data-hr-hour]').forEach(other=>{if(other!==input&&other.dataset.hrHour===input.dataset.hrHour)other.value=input.value;});};
    input.onchange=()=>{
      if(closed)return;
      const[code,type,day]=input.dataset.hrHour.split('|'),result=setCell(code,type,day,input.value);
      if(result==='split'){render();return;}
      const record=hrv1Record(model,month,code),stored=record[type][day]??'';
      input.value=stored;input.className=hrv1StatusClass(stored);
      if(result==='unknown')toast(`⚠️ '${stored}'은(는) 근태 구분에 없습니다. 휴무·결근·파견·연차·반차·병가·경조·지각·조퇴·기타 중에서 입력하세요.`);
    };
    input.onpaste=event=>{
      if(closed)return;
      const text=(event.clipboardData||window.clipboardData).getData('text');
      if(!text||!/[\t\n]/.test(text.trim()))return;
      event.preventDefault();
      const grid=text.replace(/\r/g,'').replace(/\n$/,'').split('\n').map(line=>line.split('\t'));
      const rowsEls=[...main.querySelectorAll('.hrv1-attendance tbody tr')].map(row=>[...row.querySelectorAll('[data-hr-hour]')]).filter(inputs=>inputs.length);
      const rowIndex=rowsEls.findIndex(inputs=>inputs.includes(input)),colIndex=rowsEls[rowIndex].indexOf(input);
      let count=0;
      grid.forEach((cells,r)=>{const target=rowsEls[rowIndex+r];if(!target)return;cells.forEach((cell,c)=>{const el=target[colIndex+c];if(!el)return;const[code,type,day]=el.dataset.hrHour.split('|');setCell(code,type,day,cell);count++;});});
      hrv1MarkDirty();toast(`${count}칸을 붙여넣었습니다. 저장해야 반영됩니다.`);render();
    };
  });
  hrv1WireGridNavigation(main);
  hrv1WireHorizontalScroll(main);
  document.getElementById('hrv1FillBtn').onclick=()=>{
    if(closed)return;
    let count=0;const plan=[];
    list.forEach(employee=>{const record=hrv1Record(model,month,employee.code),hours=Number(employee.standard)||8;for(let day=1;day<=meta.days;day++){const date=`${month}-${String(day).padStart(2,'0')}`;if(hrv1IsSpecialDay(model,date)||!hrv1WorkingOn(employee,date))continue;if(record.기본[day]!==undefined&&record.기본[day]!=='')continue;plan.push([record,day,hours]);count++;}});
    if(!count){toast('채울 빈칸이 없습니다.');return;}
    if(!confirm(`조회 중인 ${list.length}명의 평일 빈칸 ${count}칸에 표준시간(보통 8시간)을 채울까요?\n이미 입력된 칸과 토·일·공휴일은 그대로 둡니다. 채운 뒤 휴무·결근 등만 고치고 저장하세요.`))return;
    plan.forEach(([record,day,hours])=>{record.기본[day]=hours;});
    hrv1MarkDirty();render();
  };
  const closeBtn=document.getElementById('hrv1CloseBtn');
  if(closeBtn)closeBtn.onclick=async()=>{
    if(closed){if(!confirm(`${month} 마감을 해제할까요? 해제하면 근무시간을 다시 수정할 수 있습니다.`))return;delete model.closedMonths[month];}
    else{if(!confirm(`${month}을(를) 마감할까요?\n마감하면 근무입력을 수정할 수 없습니다. (관리자만 해제 가능)\n입력 중인 내용도 함께 저장됩니다.`))return;model.closedMonths[month]={by:currentUser&&(currentUser.username||currentUser.name)||'',at:new Date().toISOString()};}
    await hrv1Save(cfg,model,closed?`${month} 마감을 해제했습니다.`:`${month}을(를) 마감했습니다.`);
  };
  document.getElementById('hrv1ExcelAttendance').onclick=()=>hrv1ExportAttendanceExcel(model,month,list);
  document.getElementById('hrv1PrintAttendance').onclick=()=>hrv1PrintAttendance(model,month,list);
  document.getElementById('hrv1SaveAttendance').onclick=async()=>{const button=document.getElementById('hrv1SaveAttendance');button.disabled=true;button.textContent='저장 중...';const saved=await hrv1Save(cfg,model,`${month} 근무현황을 저장했습니다.`);if(!saved&&document.body.contains(button)){button.disabled=false;button.textContent='근무현황 저장';}};
}
