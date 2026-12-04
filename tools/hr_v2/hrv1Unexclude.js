function hrv1Unexclude(model,month,code){
  model.rosterExcluded[month]=(model.rosterExcluded[month]||[]).filter(item=>item!==code);
  hrv1MarkDirty();
}
function hrv1MarkDirty(){
  hrv1Dirty=true;
  const badge=document.getElementById('hrv1DirtyBadge');
  if(badge)badge.hidden=false;
}
if(!window.__hrv1DirtyWatch){
  window.__hrv1DirtyWatch=true;
  document.addEventListener('input',event=>{const target=event.target;if(target&&target.closest&&target.closest('[data-hr-hour],[data-hr-wage],[data-hr-rate],[data-hr-employee],[data-hr-paid],#hrv1DispatchPaid,#hrv1MinWage'))hrv1MarkDirty();},true);
  document.addEventListener('click',event=>{const target=event.target;if(target&&target.closest&&target.closest('[data-hr-delete],[data-hr-exit],#hrv1AddEmployee.btn'))hrv1MarkDirty();},true);
  window.addEventListener('beforeunload',event=>{if(hrv1Dirty){event.preventDefault();event.returnValue='';}});
}
/* ---- 근태 구분 (v2) ---- */
const HRV1_STATUSES=[
  {name:'휴무',key:'휴',bg:'#eceff3',fg:'#4a5868'},{name:'결근',key:'결',bg:'#fde2e2',fg:'#b42318'},
  {name:'파견',key:'파',bg:'#dcf3e6',fg:'#1d6b3a'},{name:'연차',key:'연',bg:'#dbeafe',fg:'#1d4ed8'},
  {name:'반차',key:'반',bg:'#e5efff',fg:'#1e40af'},{name:'병가',key:'병',bg:'#efe4fb',fg:'#6b2fa8'},
  {name:'경조',key:'경',bg:'#f3e8ff',fg:'#7e22ce'},{name:'지각',key:'지',bg:'#ffedd5',fg:'#b45309'},
  {name:'조퇴',key:'조',bg:'#fff1e0',fg:'#a14a00'},{name:'기타',key:'기',bg:'#f1f5f9',fg:'#334155'}
];
const HRV1_STATUS_BY_NAME=Object.fromEntries(HRV1_STATUSES.map(item=>[item.name,item]));
const HRV1_STATUS_BY_KEY=Object.fromEntries(HRV1_STATUSES.map(item=>[item.key,item]));
const HRV1_PAID_DEFAULTS={연차:8,반차:4,병가:0,경조:0};
function hrv1ParseCell(value){
  if(value===undefined||value===null||value==='')return{empty:true,status:'',hours:0,known:true};
  if(typeof value==='number')return{status:'',hours:value,known:true};
  const text=String(value).trim();
  if(/^-?\d+(?:\.\d+)?$/.test(text))return{status:'',hours:Number(text),known:true};
  const match=text.match(/^([^\d\s.]+)\s*(\d+(?:\.\d+)?)?$/);
  if(match){
    const word=match[1],item=HRV1_STATUS_BY_NAME[word]||(word.length===1&&HRV1_STATUS_BY_KEY[word])||null;
    if(item)return{status:item.name,hours:Number(match[2]||0),known:true};
  }
  return{status:'기타',hours:0,known:false,raw:text};
}
function hrv1NormalizeCell(text){
  const value=String(text||'').trim();
  if(value==='')return '';
  const parsed=hrv1ParseCell(value);
  if(!parsed.known)return value;
  if(!parsed.status)return parsed.hours;
  return parsed.hours?`${parsed.status} ${parsed.hours}`:parsed.status;
}
function hrv1N(value,digits){const text=fmtNum(value,digits);return text===''||text===undefined||text===null?'0':text;}
function hrv1CellHours(value){return hrv1ParseCell(value).hours||0;}
function hrv1CellStatus(value){return hrv1ParseCell(value).status||'';}
function hrv1EnsureStyle(){
  if(document.getElementById('hrv2-style'))return;
  const style=document.createElement('style');
  style.id='hrv2-style';
  style.textContent=`
  html body .hrv2-legend{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:2px 0 10px;font-size:12px}
  html body .hrv2-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-weight:800;font-size:12px}
  html body .hrv2-chip kbd{font-family:inherit;background:#fff;border-radius:4px;padding:0 4px;font-size:11px;color:#102d4d}
  html body .hrv2-dirty{background:#e8590c;color:#fff;font-size:12px;font-weight:800;padding:6px 12px;border-radius:999px;align-self:center}
  html body .hrv2-closed{display:inline-flex;align-items:center;gap:8px;padding:0 12px;height:38px;border-radius:8px;font-size:13px;font-weight:800}
  html body .hrv2-closed.open{background:#effaf3;border:1px solid #9fd6b2;color:#1d6b3a}
  html body .hrv2-closed.locked{background:#fff1f0;border:1px solid #f3b4ae;color:#b42318}
  html body .hrv1-attendance input.hrv2-bad{background:#fde2e2!important;color:#b42318!important;font-weight:800}
  html body .hrv1-attendance tr.hrv2-daily td{background:#f2f6fb;font-size:11px;font-weight:800;text-align:center;line-height:1.35}
  html body .hrv1-attendance td.hrv2-summary{font-size:12px;font-weight:700;color:#36506b;white-space:nowrap;text-align:left}
  html body .hrv2-warn{background:#fff8eb;border:1px solid #f3c87a;border-radius:12px;padding:10px 14px;font-size:13px;color:#6b4a00;margin-bottom:12px}
  html body .hrv2-inactive td{opacity:.6}
  html body .hrv2-paid-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;align-items:end}
  html body .hrv2-check,html body .hrv1-toolbar>label.hrv2-check{display:inline-flex!important;flex-direction:row!important;align-items:center!important;gap:8px!important;font-size:13px!important;font-weight:800!important;color:inherit!important;white-space:nowrap!important;cursor:pointer}
  html body .hrv2-check input{width:18px!important;height:18px!important;min-width:0!important;margin:0!important}
  html body .hrv2-emp-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px}
  html body .hrv2-search{display:flex;gap:8px;align-items:center}
  html body .hrv2-search input{height:40px!important;width:220px!important}
  html body .hrv2-toggles{display:flex;gap:20px;align-items:center;height:40px;padding:0 16px;border:1px solid var(--line,#d7e1ec);border-radius:10px;background:rgba(127,160,190,.08)}
  html body .hrv2-counts{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap}
  html body .hrv2-counts span{padding:7px 13px;border-radius:999px;background:rgba(47,128,201,.1);font-size:13px;font-weight:700}
  html body .hrv2-emp-layout{display:flex;gap:16px;align-items:flex-start;margin-top:16px}
  html body .hrv2-emp-layout>.card{margin-top:0!important}
  html body .hrv2-emp-list{flex:1 1 auto;min-width:0}
  html body .hrv2-table-wrap{overflow-x:auto;border:1px solid var(--line,#d7e1ec);border-radius:12px}
  html body .hrv2-emp-table{width:100%;border-collapse:collapse;font-size:13px}
  html body .hrv2-emp-table th{background:linear-gradient(180deg,#123e67,#0a2b4e);color:#f7fbff;padding:11px 8px;font-weight:800;white-space:nowrap;text-align:center}
  html body .hrv2-emp-table td{padding:10px 8px;border-bottom:1px solid var(--line,#e3e9f1);text-align:center;white-space:nowrap}
  html body .hrv2-emp-table tbody tr{cursor:pointer}
  html body .hrv2-emp-table tbody tr:hover td{background:rgba(47,128,201,.07)}
  html body .hrv2-emp-table tr.hrv2-selected td{background:rgba(47,128,201,.16)!important}
  html body .hrv2-emp-table td.hrv2-name{font-weight:800;text-align:left}
  html body .hrv2-emp-table td.hrv2-memo{max-width:220px;overflow:hidden;text-overflow:ellipsis;text-align:left;color:#5b6f84}
  html body .hrv2-emp-table .hrv2-edit{height:32px!important;padding:0 12px!important}
  html body .hrv2-missing{color:#b45309;font-weight:800}
  html body .hrv2-badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:800}
  html body .hrv2-badge.in{background:#e3f5ea;color:#1d6b3a}html body .hrv2-badge.out{background:#fde2e2;color:#b42318}
  html body .hrv2-badge.on{background:#dbeafe;color:#1d4ed8}html body .hrv2-badge.off{background:#e5e7eb;color:#4b5563}
  html body .hrv2-drawer{position:sticky;top:12px;flex:0 0 400px;max-height:calc(100vh - 24px);display:flex;flex-direction:column;background:var(--card,#fff);border:1px solid var(--line,#d7e1ec);border-radius:16px;box-shadow:0 12px 30px rgba(15,43,74,.14);overflow:hidden}
  html body .hrv2-drawer-head{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:14px 16px;background:linear-gradient(180deg,#123e67,#0a2b4e);color:#fff}
  html body .hrv2-drawer-head h3{margin:2px 0 0;font-size:18px}html body .hrv2-drawer-head small{opacity:.8}
  html body .hrv2-drawer-head .btn{background:transparent!important;color:#fff!important;border-color:rgba(255,255,255,.5)!important}
  html body .hrv2-drawer-body{overflow:auto;padding:16px;display:grid;grid-template-columns:1fr 1fr;gap:12px}
  html body .hrv2-field{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:800;color:var(--muted,#5b6f84)}
  html body .hrv2-field.wide,html body .hrv2-drawer-note{grid-column:1/-1}
  html body .hrv2-field input,html body .hrv2-field select{width:100%!important;height:40px!important;box-sizing:border-box}
  html body .hrv2-drawer-note{margin:0;font-size:12px;color:#5b6f84;line-height:1.6}
  html body .hrv2-drawer-foot{display:flex;gap:8px;padding:12px 16px;border-top:1px solid var(--line,#e3e9f1)}
  @media (max-width:1280px){.hrv2-drawer{position:fixed;right:12px;top:12px;bottom:12px;z-index:60;width:min(420px,calc(100vw - 24px));max-height:none}}
  html body details.hrv2-warn summary{cursor:pointer;list-style:none}html body details.hrv2-warn summary span{margin-left:8px;font-size:12px;text-decoration:underline}
  html body .hrv1-kpis{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))!important}
  html body .hrv2-help{display:flex;flex-direction:column;gap:10px;padding:14px 16px;border:1px solid var(--line,#d7e1ec);border-radius:14px;background:rgba(47,128,201,.05);margin:6px 0 10px}
  html body .hrv2-legend{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:15px;margin:0}
  html body .hrv2-legend>b{font-size:15px;margin-right:6px}
  html body .hrv2-chip{font-size:14px!important;padding:6px 13px!important}
  html body .hrv2-chip kbd{font-size:13px!important;padding:1px 6px!important}
  html body .hrv2-howto{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:13.5px;color:#36506b}
  html body .hrv2-howto b{display:inline-block;background:#fff;border:1px solid #cfdbe7;border-radius:6px;padding:1px 8px;margin-right:5px;color:#102d4d}
  html body .hrv2-range{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:2px 0 10px}
  html body .hrv2-range button{height:38px;padding:0 18px;border-radius:999px;border:1px solid var(--line,#c8d4e2);background:var(--card,#fff);color:inherit;font-weight:800;font-family:inherit;cursor:pointer}
  html body .hrv2-range button.active{background:#123e67;border-color:#123e67;color:#fff}
  html body .hrv2-range span{font-size:12px;color:#5b6f84;margin-left:6px}
  html body .hrv1-attendance{width:max-content!important;min-width:100%!important;table-layout:auto!important}
  html body .hrv1-top-scroll>div{min-width:0!important}
  html body .hrv1-attendance tbody td{height:auto!important}
  html body .hrv1-attendance tbody tr:first-child td{height:auto!important}
  html body .hrv1-attendance tbody tr:first-child .hrv1-day-cell{margin-top:0!important}
  html body .hrv1-attendance th{top:0!important}
  html body .hrv1-attendance .hrv1-day-head{width:74px!important;min-width:74px!important}
  html body .hrv1-attendance.hrv2-compact .hrv1-day-head{width:104px!important;min-width:104px!important}
  html body .hrv1-attendance thead th:not(.hrv1-day-head):not(.hrv1-sticky):not(.hrv1-join){min-width:66px}
  html body .hrv1-day-cell{grid-template-rows:28px auto!important;min-height:58px!important;gap:10px!important;padding:4px 0!important;align-content:start!important}
  html body #app .main .hrv1-attendance .hrv1-day-cell input:not([type="checkbox"]):not([type="radio"]):not([type="file"]),html body .hrv1-day-cell input{height:28px!important;min-height:28px!important;max-height:28px!important;font-size:14px!important;box-sizing:border-box!important;padding:0 4px!important}
  html body #app .main .hrv1-attendance .hrv1-detail-row input:not([type="checkbox"]):not([type="radio"]):not([type="file"]),html body .hrv1-detail-row input{height:28px!important;min-height:28px!important;max-height:28px!important;box-sizing:border-box!important}
  html body .hrv1-day-cell small{min-height:18px!important;font-size:13px!important;line-height:1.25!important}
  html body .hrv1-day-cell small .mode{font-size:13px!important;letter-spacing:.5px}
  html body .hrv1-day-cell small .empty{font-size:13px!important}
  html body .hrv1-day-note-list{flex-wrap:wrap!important;white-space:normal!important;overflow:visible!important;row-gap:2px!important;max-width:100%}
  html body .hrv1-day-note-list i{font-size:12.5px!important;padding:1px 4px!important}
  html body .hrv1-attendance td.hrv2-summary{min-width:120px}
  html body .hrv1-cost-table{width:max-content!important;min-width:100%!important;table-layout:auto!important}
  html body .hrv1-cost-table th{min-width:86px}
  html body .hrv1-cost-table th:nth-child(1){min-width:50px!important}html body .hrv1-cost-table th:nth-child(2){min-width:120px!important}
  html body .hrv1-cost-table input{min-width:92px}
  ${HRV1_STATUSES.map(item=>`html body .hrv1-attendance input.hrv2-st-${item.name}{background:${item.bg}!important;color:${item.fg}!important;font-weight:800}`).join('\n')}
  `;
  document.head.appendChild(style);
}
function hrv1StatusClass(value){
  const parsed=hrv1ParseCell(value);
  if(parsed.empty)return '';
  if(!parsed.known)return 'hrv2-st-기타';
  if(!parsed.status&&(parsed.hours<0||parsed.hours>16))return 'hrv2-bad';
  return parsed.status?`hrv2-st-${parsed.status}`:'';
}
function hrv1IsClosed(model,month){return !!(model.closedMonths&&model.closedMonths[month]);}
function hrv1DateEligible(employee,month){
  const meta=hrv1MonthMeta(month),end=`${month}-${String(meta.days).padStart(2,'0')}`,start=`${month}-01`;
  const join=hrv1ValidDate(employee.join)?employee.join:'',exit=hrv1ValidDate(employee.exit)?employee.exit:'';
  if(join&&join>end)return false;
  if(exit)return exit>=start;
  return employee.status!=='퇴사';
}
function hrv1MonthHasData(model,month,code){
  const record=model.monthly&&model.monthly[month]&&model.monthly[month][code];
  return !!record&&HRV1_TYPES.some(type=>Object.values(record[type]||{}).some(value=>value!==''&&value!==null&&value!==undefined));
}
function hrv1WorkingOn(employee,date){
  const join=hrv1ValidDate(employee.join)?employee.join:'',exit=hrv1ValidDate(employee.exit)?employee.exit:'';
  return (!join||join<=date)&&(!exit||exit>=date);
}
/* 한 직원·한 달 기록의 시간·근태 집계 */
function hrv1RecordStats(model,record){
  const paidHours=Object.assign({},HRV1_PAID_DEFAULTS,model.paidHours||{});
  const out={statusDays:{},paidLeaveHours:0,dispatchBase:0,dispatchSpecial:0};
  ['기본','특근'].forEach(type=>Object.values(record[type]||{}).forEach(value=>{
    const parsed=hrv1ParseCell(value);
    if(!parsed.status)return;
    out.statusDays[parsed.status]=(out.statusDays[parsed.status]||0)+1;
    out.paidLeaveHours+=Number(paidHours[parsed.status])||0;
    if(parsed.status==='파견'){if(type==='기본')out.dispatchBase+=parsed.hours;else out.dispatchSpecial+=parsed.hours;}
  }));
  return Object.assign(out,hrv1CalculatedTotals(record));
}
function hrv1StatusSummary(statusDays){
  return HRV1_STATUSES.filter(item=>statusDays[item.name]).map(item=>`${item.key}${statusDays[item.name]}`).join(' ');
}
/* 시급 이력: 적용 시작월 기준 */
function hrv1WageFor(model,code,month){
  const list=(model.wageHistory&&model.wageHistory[code])||[];
  let found=null;
  list.forEach(entry=>{if(entry.from<=month&&(!found||entry.from>=found.from))found=entry;});
  return found||model.wages[code]||{hourly:0,meal:0,transport:0,position:0,other:0,from:''};
}
function hrv1SetWage(model,code,month,key,value){
  if(!model.wageHistory[code])model.wageHistory[code]=[];
  const list=model.wageHistory[code];
  let entry=list.find(item=>item.from===month);
  if(!entry){
    const base=hrv1WageFor(model,code,month);
    entry={from:month,hourly:Number(base.hourly)||0,meal:Number(base.meal)||0,transport:Number(base.transport)||0,position:Number(base.position)||0,other:Number(base.other)||0};
    list.push(entry);
    list.sort((a,b)=>a.from<b.from?-1:1);
  }
  entry[key]=value;
  const latest=list[list.length-1];
  model.wages[code]={hourly:latest.hourly,meal:latest.meal,transport:latest.transport,position:latest.position,other:latest.other};
}
function hrv1PrevMonth(month){const[y,m]=month.split('-').map(Number);const d=new Date(y,m-2,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;}
