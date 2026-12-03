function hrv1Model(cfg){
  if(!cfg.hrAttendanceV1||typeof cfg.hrAttendanceV1!=='object')cfg.hrAttendanceV1=hrv1SeedModel();
  const model=cfg.hrAttendanceV1;
  if(!Array.isArray(model.employees))model.employees=[];
  if(!model.monthly||typeof model.monthly!=='object')model.monthly={};
  if(!model.rosters||typeof model.rosters!=='object')model.rosters={};
  if(!model.wages||typeof model.wages!=='object')model.wages={};
  if(!model.rates||typeof model.rates!=='object')model.rates={over:1.5,night:.5,special:1.5,specialOver:2};
  if(!model.holidays||typeof model.holidays!=='object')model.holidays={};
  if(!model.paidHours||typeof model.paidHours!=='object')model.paidHours=Object.assign({},HRV1_PAID_DEFAULTS);
  if(typeof model.dispatchPaid!=='boolean')model.dispatchPaid=true;
  if(!(Number(model.minWage)>=0))model.minWage=0;
  if(!model.closedMonths||typeof model.closedMonths!=='object')model.closedMonths={};
  if(!model.v2From)model.v2From='2026-12';
  model.employees.forEach(employee=>{
    if(employee.active!=='미사용')employee.active='사용';
    if(typeof employee.memo!=='string')employee.memo='';
  });
  if(!model.rosterExcluded||typeof model.rosterExcluded!=='object'){
    model.rosterExcluded={};
    const currentMonth=todayStr().slice(0,7);
    Object.entries(model.rosters).forEach(([month,codes])=>{
      if(!Array.isArray(codes)||month>=currentMonth)return;
      const kept=new Set(codes);
      model.rosterExcluded[month]=model.employees.filter(employee=>hrv1DateEligible(employee,month)&&!kept.has(employee.code)).map(employee=>employee.code);
    });
  }
  model.employees.forEach(employee=>{if(!model.wages[employee.code])model.wages[employee.code]={hourly:0,meal:0,transport:0,position:0,other:0};});
  if(!model.wageHistory||typeof model.wageHistory!=='object'){
    model.wageHistory={};
    Object.entries(model.wages).forEach(([code,wage])=>{model.wageHistory[code]=[{from:'2000-01',hourly:Number(wage.hourly)||0,meal:Number(wage.meal)||0,transport:Number(wage.transport)||0,position:Number(wage.position)||0,other:Number(wage.other)||0}];});
  }
  model.employees.forEach(employee=>{if(!model.wageHistory[employee.code]){const wage=model.wages[employee.code];model.wageHistory[employee.code]=[{from:'2000-01',hourly:Number(wage.hourly)||0,meal:Number(wage.meal)||0,transport:Number(wage.transport)||0,position:Number(wage.position)||0,other:Number(wage.other)||0}];}});
  Object.entries(model.monthly).forEach(([month,employees])=>Object.values(employees||{}).forEach(record=>{
    HRV1_TYPES.forEach(type=>{if(!record[type])record[type]={};});
    Object.keys(record.기본).forEach(day=>{
      const date=`${month}-${String(day).padStart(2,'0')}`;
      if(hrv1IsSpecialDay(model,date)&&record.특근[day]===undefined){record.특근[day]=record.기본[day];delete record.기본[day];}
    });
    Object.keys(record.연장).forEach(day=>{
      const date=`${month}-${String(day).padStart(2,'0')}`;
      if(hrv1IsSpecialDay(model,date)&&record.특근잔업[day]===undefined){record.특근잔업[day]=record.연장[day];delete record.연장[day];}
    });
  }));
  return model;
}
function hrv1Validate(model){
  const errors=[],warnings=[],seen=new Map();
  (model.employees||[]).forEach((employee,index)=>{
    const code=String(employee.code||'').trim(),name=String(employee.name||'').trim(),label=`${index+1}번 ${name||'(이름 없음)'}${code?` [${code}]`:''}`;
    if(!code)errors.push(`${label}: 사번이 비어 있습니다.`);
    else if(seen.has(code))errors.push(`${label}: 사번이 ${seen.get(code)}와 중복됩니다.`);
    else seen.set(code,label);
    [['join','입사일'],['exit','퇴사일']].forEach(([key,title])=>{if(employee[key]&&!hrv1ValidDate(employee[key]))errors.push(`${label}: ${title} '${employee[key]}' 형식이 잘못되었습니다. (예: 2026-03-09)`);});
    if(hrv1ValidDate(employee.join)&&hrv1ValidDate(employee.exit)&&employee.exit<employee.join)errors.push(`${label}: 퇴사일이 입사일보다 빠릅니다.`);
    if(employee.active==='미사용')return;
    if(employee.status==='퇴사'&&!employee.exit)warnings.push(`${label}: 퇴사 상태인데 퇴사일이 없습니다. (모든 달 근무입력에서 제외됩니다)`);
    if(!name||name==='신규 직원')warnings.push(`${label}: 이름을 입력하거나, 실제 직원이 아니면 사용여부를 '미사용'으로 바꿔주세요.`);
  });
  return{errors,warnings};
}
function hrv1Eligible(employee,month){
  return employee.active!=='미사용'&&hrv1DateEligible(employee,month);
}
function hrv1Roster(model,month){
  if(!model.rosterExcluded||typeof model.rosterExcluded!=='object')model.rosterExcluded={};
  const excluded=new Set(model.rosterExcluded[month]||[]);
  model.rosters[month]=model.employees.filter(employee=>hrv1DateEligible(employee,month)&&!excluded.has(employee.code)&&(employee.active!=='미사용'||hrv1MonthHasData(model,month,employee.code))).map(employee=>employee.code);
  return model.rosters[month];
}
function hrv1Sum(map){return Object.values(map||{}).reduce((sum,value)=>sum+hrv1CellHours(value),0);}
function hrv1CalculatedTotals(record){
  const rawBase=hrv1Sum(record.기본),shortLeave=hrv1Sum(record['조퇴/외출/지각']),base=Math.max(0,rawBase-shortLeave),over=hrv1Sum(record.연장),night=hrv1Sum(record.심야),special=hrv1Sum(record.특근),specialOver=hrv1Sum(record.특근잔업);
  return{rawBase,base,over,night,special,specialOver,shortLeave,grand:base+over+night+special+specialOver};
}
function hrv1ExportAttendanceExcel(model,month,list){
  if(typeof XLSX==='undefined'){toast('⚠️ 엑셀 저장 모듈을 불러오지 못했습니다.');return;}
  const meta=hrv1MonthMeta(month),dayHeaders=Array.from({length:meta.days},(_,index)=>`${index+1}일(${meta.weekday(index+1)})`);
  const detailRows=[['No.','사번','성명','입사일','근무구분',...dayHeaders,'구분합계']];
  const summaryRows=[['No.','사번','성명','기본합계','연장합계','심야합계','특근합계','특근잔업합계','조퇴·외출·지각합계','총합계']];
  const statusRows=[['No.','사번','성명',...HRV1_STATUSES.map(item=>item.name),'유급휴가(H)']];
  list.forEach((employee,index)=>{
    const record=hrv1Record(model,month,employee.code);
    const calculated=hrv1CalculatedTotals(record),stats=hrv1RecordStats(model,record);
    HRV1_TYPES.forEach((type,typeIndex)=>detailRows.push([
      typeIndex===0?index+1:'',typeIndex===0?employee.code:'',typeIndex===0?employee.name:'',typeIndex===0?employee.join||'':'',
      type,...Array.from({length:meta.days},(_,dayIndex)=>record[type][dayIndex+1]??''),type==='기본'?calculated.base:hrv1Sum(record[type])
    ]));
    summaryRows.push([index+1,employee.code,employee.name,calculated.base,calculated.over,calculated.night,calculated.special,calculated.specialOver,calculated.shortLeave,calculated.grand]);
    statusRows.push([index+1,employee.code,employee.name,...HRV1_STATUSES.map(item=>stats.statusDays[item.name]||''),stats.paidLeaveHours||'']);
  });
  const holidayRows=[['일자','요일','공휴일'],...Array.from({length:meta.days},(_,index)=>{
    const day=index+1,date=`${month}-${String(day).padStart(2,'0')}`,holiday=hrv1Holiday(model,date);
    return holiday?[date,meta.weekday(day),holiday]:null;
  }).filter(Boolean)];
  try{
    const workbook=XLSX.utils.book_new(),detailSheet=XLSX.utils.aoa_to_sheet(detailRows),summarySheet=XLSX.utils.aoa_to_sheet(summaryRows),statusSheet=XLSX.utils.aoa_to_sheet(statusRows),holidaySheet=XLSX.utils.aoa_to_sheet(holidayRows);
    detailSheet['!cols']=[{wch:6},{wch:11},{wch:12},{wch:12},{wch:14},...Array.from({length:meta.days},()=>({wch:7})),{wch:11}];
    summarySheet['!cols']=[{wch:6},{wch:11},{wch:12},...Array.from({length:7},()=>({wch:13}))];
    statusSheet['!cols']=[{wch:6},{wch:11},{wch:12},...HRV1_STATUSES.map(()=>({wch:7})),{wch:12}];
    holidaySheet['!cols']=[{wch:13},{wch:8},{wch:22}];
    XLSX.utils.book_append_sheet(workbook,detailSheet,'월간근무현황');
    XLSX.utils.book_append_sheet(workbook,summarySheet,'직원별합계');
    XLSX.utils.book_append_sheet(workbook,statusSheet,'근태현황');
    XLSX.utils.book_append_sheet(workbook,holidaySheet,'공휴일');
    XLSX.writeFile(workbook,normalizeCompanyFilename(`${companyFilePrefix()}_직원근무현황_${month}.xlsx`));
    toast('직원 근무현황 엑셀 저장 완료');
  }catch(error){toast('⚠️ 엑셀 저장 실패: '+(error&&error.message||error));}
}
