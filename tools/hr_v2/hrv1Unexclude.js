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
function hrv1CellHours(value){return hrv1ParseCell(value).hours||0;}
function hrv1CellStatus(value){return hrv1ParseCell(value).status||'';}
function hrv1EnsureStyle(){
  if(document.getElementById('hrv2-style'))return;
  const style=document.createElement('style');
  style.id='hrv2-style';
  style.textContent=`
  .hrv2-legend{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:2px 0 10px;font-size:12px}
  .hrv2-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-weight:800;font-size:12px}
  .hrv2-chip kbd{font-family:inherit;background:#fff;border-radius:4px;padding:0 4px;font-size:11px;color:#102d4d}
  .hrv2-dirty{background:#e8590c;color:#fff;font-size:12px;font-weight:800;padding:6px 12px;border-radius:999px;align-self:center}
  .hrv2-closed{display:inline-flex;align-items:center;gap:8px;padding:0 12px;height:38px;border-radius:8px;font-size:13px;font-weight:800}
  .hrv2-closed.open{background:#effaf3;border:1px solid #9fd6b2;color:#1d6b3a}
  .hrv2-closed.locked{background:#fff1f0;border:1px solid #f3b4ae;color:#b42318}
  .hrv1-attendance input.hrv2-bad{background:#fde2e2!important;color:#b42318!important;font-weight:800}
  .hrv1-attendance tr.hrv2-daily td{background:#f2f6fb;font-size:11px;font-weight:800;text-align:center;line-height:1.35}
  .hrv1-attendance td.hrv2-summary{font-size:12px;font-weight:700;color:#36506b;white-space:nowrap;text-align:left}
  .hrv2-warn{background:#fff8eb;border:1px solid #f3c87a;border-radius:12px;padding:10px 14px;font-size:13px;color:#6b4a00;margin-bottom:12px}
  .hrv2-inactive td{opacity:.6}
  .hrv2-paid-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;align-items:end}
  ${HRV1_STATUSES.map(item=>`.hrv1-attendance input.hrv2-st-${item.name}{background:${item.bg}!important;color:${item.fg}!important;font-weight:800}`).join('\n')}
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
