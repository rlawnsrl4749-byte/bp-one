"""BP ONE index.html — 직원근무현황(근무입력·직원기본정보) 수정 패치 v1 (2026-12-03)

1) 근무입력 명단 '조회 시 자동 갱신' : 직원 기본정보(입사·퇴사)를 기준으로 매번 명단을 다시 만듦
   - 퇴사자: 퇴사일이 있으면 퇴사한 달까지만, 퇴사일 없이 '퇴사' 상태면 표시 안 함
   - 근무입력에서 '삭제'한 직원은 rosterExcluded 에 기억, '이달 직원 추가'로 다시 넣으면 해제
   - 지난 달의 기존 명단은 처음 한 번 rosterExcluded 로 옮겨 그대로 유지, 이번 달·이후는 완전 자동
2) 데이터 꼬임 방지
   - 근무·직원 저장 시 서버 최신 설정을 다시 읽어 hrAttendanceV1 만 교체 저장
   - 다른 사용자가 먼저 저장했으면 덮어쓸지 / 최신 불러올지 확인
   - 다른 화면의 설정 저장(saveConfig)은 서버의 최신 근무·직원 데이터를 유지
   - 입력 중이 아니면 월 조회/화면 진입 시 서버 최신 근무자료로 갱신, 미저장 상태로 나가면 경고
3) 입력 검증 : 사번 중복·날짜 형식(1990~2100)·퇴사일<입사일 저장 차단, 빈 이름/퇴사일 누락 경고,
   과거 근무기록 있는 직원 이름 변경 시 확인
"""
import sys

src, dst = sys.argv[1], sys.argv[2]
h = open(src, encoding='utf-8', newline='').read()


def rep(old, new, count=1):
    global h
    n = h.count(old)
    if n != count:
        raise SystemExit(f'PATCH FAIL ({n} matches, expected {count}):\n{old[:200]}')
    h = h.replace(old, new)


# --- helpers / state -------------------------------------------------------
rep("let hrv1DraftConfig=null,hrv1DraftCompany='';",
"""let hrv1DraftConfig=null,hrv1DraftCompany='',hrv1BaseUpdatedAt='',hrv1LastServerCheck=0,hrv1Dirty=false;
function hrv1ValidDate(value){const text=String(value||'');return /^\\d{4}-\\d{2}-\\d{2}$/.test(text)&&text>='1990-01-01'&&text<='2100-12-31';}
async function hrv1FetchServerConfig(companyCode){
  const result=await sb.from('module_records').select('payload').eq('company_code',companyCode||activeCompanyCode||'BLUEPINE').eq('module','app_config').eq('record_id',CONFIG_KEY).maybeSingle();
  if(result.error)throw result.error;
  return result.data&&result.data.payload||null;
}
function hrv1HasHistory(model,code){
  return Object.values(model.monthly||{}).some(month=>month&&month[code]&&HRV1_TYPES.some(type=>Object.keys(month[code][type]||{}).length));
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
    if(employee.status==='퇴사'&&!employee.exit)warnings.push(`${label}: 퇴사 상태인데 퇴사일이 없습니다. (모든 달 근무입력에서 제외됩니다)`);
    if(!name||name==='신규 직원')warnings.push(`${label}: 이름을 입력해주세요.`);
  });
  return{errors,warnings};
}
function hrv1Exclude(model,month,code){
  if(!model.rosterExcluded[month])model.rosterExcluded[month]=[];
  if(!model.rosterExcluded[month].includes(code))model.rosterExcluded[month].push(code);
  hrv1Dirty=true;
}
function hrv1Unexclude(model,month,code){
  model.rosterExcluded[month]=(model.rosterExcluded[month]||[]).filter(item=>item!==code);
  hrv1Dirty=true;
}
if(!window.__hrv1DirtyWatch){
  window.__hrv1DirtyWatch=true;
  document.addEventListener('input',event=>{const target=event.target;if(target&&target.closest&&target.closest('[data-hr-hour],[data-hr-wage],[data-hr-rate],[data-hr-employee]'))hrv1Dirty=true;},true);
  document.addEventListener('click',event=>{const target=event.target;if(target&&target.closest&&target.closest('[data-hr-delete],#hrv1AddEmployee.btn'))hrv1Dirty=true;},true);
  window.addEventListener('beforeunload',event=>{if(hrv1Dirty){event.preventDefault();event.returnValue='';}});
}""")

# --- model: rosterExcluded + one-time migration ------------------------------
rep("""  if(!model.holidays||typeof model.holidays!=='object')model.holidays={};
  model.employees.forEach(employee=>{if(!model.wages""",
"""  if(!model.holidays||typeof model.holidays!=='object')model.holidays={};
  if(!model.rosterExcluded||typeof model.rosterExcluded!=='object'){
    model.rosterExcluded={};
    const currentMonth=todayStr().slice(0,7);
    Object.entries(model.rosters).forEach(([month,codes])=>{
      if(!Array.isArray(codes)||month>=currentMonth)return;
      const kept=new Set(codes);
      model.rosterExcluded[month]=model.employees.filter(employee=>hrv1Eligible(employee,month)&&!kept.has(employee.code)).map(employee=>employee.code);
    });
  }
  model.employees.forEach(employee=>{if(!model.wages""")

# --- eligibility ---------------------------------------------------------------
rep("""function hrv1Eligible(employee,month){
  const meta=hrv1MonthMeta(month),end=`${month}-${String(meta.days).padStart(2,'0')}`,start=`${month}-01`;
  return employee.status!=='퇴사'&&(!employee.join||employee.join<=end)&&(!employee.exit||employee.exit>=start);
}""",
"""function hrv1Eligible(employee,month){
  const meta=hrv1MonthMeta(month),end=`${month}-${String(meta.days).padStart(2,'0')}`,start=`${month}-01`;
  const join=hrv1ValidDate(employee.join)?employee.join:'',exit=hrv1ValidDate(employee.exit)?employee.exit:'';
  if(join&&join>end)return false;
  if(exit)return exit>=start;
  return employee.status!=='퇴사';
}""")

# --- roster: auto refresh ------------------------------------------------------
rep("""function hrv1Roster(model,month){
  if(!Array.isArray(model.rosters[month]))model.rosters[month]=model.employees.filter(employee=>hrv1Eligible(employee,month)).map(employee=>employee.code);
  return model.rosters[month];
}""",
"""function hrv1Roster(model,month){
  if(!model.rosterExcluded||typeof model.rosterExcluded!=='object')model.rosterExcluded={};
  const excluded=new Set(model.rosterExcluded[month]||[]);
  model.rosters[month]=model.employees.filter(employee=>hrv1Eligible(employee,month)&&!excluded.has(employee.code)).map(employee=>employee.code);
  return model.rosters[month];
}""")

# --- load: refresh from server when not editing -------------------------------
rep("""async function hrv1LoadConfig(){
  const companyCode=activeCompanyCode||'BLUEPINE';
  if(!hrv1DraftConfig||hrv1DraftCompany!==companyCode){
    hrv1DraftConfig=await loadConfig();
    hrv1DraftCompany=companyCode;
  }
  return hrv1DraftConfig;
}""",
"""async function hrv1LoadConfig(){
  const companyCode=activeCompanyCode||'BLUEPINE';
  if(!hrv1DraftConfig||hrv1DraftCompany!==companyCode){
    hrv1DraftConfig=await loadConfig();
    hrv1DraftCompany=companyCode;
    hrv1BaseUpdatedAt=hrv1DraftConfig.hrAttendanceV1&&hrv1DraftConfig.hrAttendanceV1.updatedAt||'';
    hrv1LastServerCheck=0;hrv1Dirty=false;
  }
  if(!hrv1Dirty&&Date.now()-hrv1LastServerCheck>10000){
    hrv1LastServerCheck=Date.now();
    try{
      const server=await hrv1FetchServerConfig(companyCode),serverHr=server&&server.hrAttendanceV1;
      if(serverHr&&(serverHr.updatedAt||'')!==hrv1BaseUpdatedAt){
        hrv1DraftConfig.hrAttendanceV1=JSON.parse(JSON.stringify(serverHr));
        hrv1BaseUpdatedAt=serverHr.updatedAt||'';
      }
    }catch(error){console.warn('[근무현황] 최신 자료 확인 실패',error);}
  }
  return hrv1DraftConfig;
}""")

# --- save: validate + merge into latest server config + conflict check --------
rep("""async function hrv1Save(cfg,model,message){
  model.updatedAt=new Date().toISOString();
  try{
    const saved=await saveConfig(cfg);
    hrv1DraftConfig=saved;
    hrv1DraftCompany=activeCompanyCode||'BLUEPINE';
    toast(message);
    await render();
    return true;
  }catch(error){
    toast('⚠️ 저장 실패: '+(error&&error.message||error));
    return false;
  }
}""",
"""async function hrv1Save(cfg,model,message){
  const check=hrv1Validate(model);
  if(check.errors.length){alert('저장할 수 없습니다. 아래 내용을 먼저 고쳐주세요.\\n\\n'+check.errors.slice(0,12).join('\\n'));return false;}
  if(state.view==='직원기본정보'&&check.warnings.length&&!confirm('확인이 필요한 직원정보가 있습니다.\\n\\n'+check.warnings.slice(0,12).join('\\n')+(check.warnings.length>12?`\\n외 ${check.warnings.length-12}건`:'')+'\\n\\n그대로 저장할까요?'))return false;
  const companyCode=activeCompanyCode||'BLUEPINE';
  try{
    const server=await hrv1FetchServerConfig(companyCode),serverHr=server&&server.hrAttendanceV1,serverAt=serverHr&&serverHr.updatedAt||'';
    if(serverAt&&serverAt!==hrv1BaseUpdatedAt){
      const when=new Date(serverAt).toLocaleString('ko-KR');
      if(!confirm(`다른 사용자(또는 다른 창)가 ${when}에 근무·직원 정보를 먼저 저장했습니다.\\n\\n[확인] 지금 화면 내용으로 저장 (먼저 저장된 근무·직원 정보는 덮어씀)\\n[취소] 저장하지 않고 최신 자료 다시 불러오기`)){
        hrv1DraftConfig=null;hrv1Dirty=false;await render();return false;
      }
    }
    model.updatedAt=new Date().toISOString();
    const target=server?normalizeConfig(JSON.parse(JSON.stringify(server))):cfg;
    target.hrAttendanceV1=model;
    const saved=await saveConfig(target,{keepHr:true});
    hrv1DraftConfig=saved;
    hrv1DraftCompany=companyCode;
    hrv1BaseUpdatedAt=model.updatedAt;hrv1Dirty=false;hrv1LastServerCheck=Date.now();
    toast(message);
    await render();
    return true;
  }catch(error){
    toast('⚠️ 저장 실패: '+(error&&error.message||error));
    return false;
  }
}""")

# --- attendance screen handlers -----------------------------------------------
rep("document.getElementById('hrv1Month').onchange=event=>{state.hrMonth=event.target.value;state.hrExpanded=[];render();};",
    "document.getElementById('hrv1Month').onchange=event=>{state.hrMonth=event.target.value;state.hrExpanded=[];hrv1LastServerCheck=0;render();};")
rep("model.rosters[month]=[...new Set([...roster,code])];render();}",
    "hrv1Unexclude(model,month,code);render();}")
rep("model.rosters[month]=roster.filter(code=>code!==employee.code);state.hrExpanded",
    "hrv1Exclude(model,month,employee.code);state.hrExpanded")

# --- cost screen uses refreshed roster ----------------------------------------
rep("const allowanceMonths=months.filter(month=>(model.rosters[month]||Object.keys(model.monthly[month]||{})).includes(employee.code)).length;",
    "const allowanceMonths=months.filter(month=>hrv1Roster(model,month).includes(employee.code)).length;")
rep("const rosterCodes=new Set(months.flatMap(month=>model.rosters[month]||Object.keys(model.monthly[month]||{})));",
    "const rosterCodes=new Set(months.flatMap(month=>hrv1Roster(model,month)));")

# --- employee screen ----------------------------------------------------------
rep("""<input data-key="join" type="date" value="${employee.join||''}">""",
    """<input data-key="join" type="date" min="1990-01-01" max="2100-12-31" value="${employee.join||''}">""")
rep("""<input data-key="exit" type="date" value="${employee.exit||''}">""",
    """<input data-key="exit" type="date" min="1990-01-01" max="2100-12-31" value="${employee.exit||''}">""")
rep("input.onchange=()=>{const employee=model.employees.find(item=>item.code===row.dataset.hrEmployee);const oldCode=employee.code",
    """input.onchange=()=>{const employee=model.employees.find(item=>item.code===row.dataset.hrEmployee);if(!employee)return;hrv1Dirty=true;
    if(input.dataset.key==='name'){const prevName=String(employee.name||'').trim(),nextName=input.value.trim();if(prevName&&prevName!=='신규 직원'&&nextName!==prevName&&hrv1HasHistory(model,employee.code)&&!confirm(`'${prevName}' 직원은 과거 근무기록이 있습니다.\\n이름을 바꾸면 과거 근무기록도 '${nextName||'(빈 이름)'}' 이름으로 표시됩니다.\\n\\n같은 사람의 이름 수정이면 [확인]\\n다른 사람이면 [취소] 후 '＋ 직원 추가'로 새로 등록하세요.`)){input.value=employee.name||'';return;}}
    if((input.dataset.key==='join'||input.dataset.key==='exit')&&input.value&&!hrv1ValidDate(input.value)){toast('⚠️ 날짜를 다시 확인해주세요. (1990~2100년, 예: 2026-03-09)');input.value=employee[input.dataset.key]||'';return;}
    const oldCode=employee.code""")
rep("Object.values(model.rosters).forEach(roster=>{const index=roster.indexOf(oldCode);if(index>=0)roster[index]=value;});",
    "Object.values(model.rosters).forEach(roster=>{const index=roster.indexOf(oldCode);if(index>=0)roster[index]=value;});Object.values(model.rosterExcluded||{}).forEach(list=>{const index=list.indexOf(oldCode);if(index>=0)list[index]=value;});")

# --- other screens never overwrite 근무·직원 data -------------------------------
rep("""async function saveConfig(cfg,options={}){
  const c = await ensureCache();""",
"""async function saveConfig(cfg,options={}){
  if(!options.keepHr&&cfg&&typeof hrv1FetchServerConfig==='function'){
    try{const server=await hrv1FetchServerConfig(activeCompanyCode||'BLUEPINE');if(server&&server.hrAttendanceV1)cfg.hrAttendanceV1=server.hrAttendanceV1;}
    catch(error){console.warn('[설정 저장] 최신 근무·직원 자료 확인 실패',error);}
  }
  const c = await ensureCache();""")

open(dst, 'w', encoding='utf-8', newline='').write(h)
print('patched OK', len(h))
