function hrv1Tabs(active){
  /* 인건비 계산은 인사·근태 메뉴에서만 별도 화면으로 연다 (근무입력·기본정보 탭에서 제외) */
  if(active==='인건비계산')return '';
  const permissions=currentUser&&currentUser.perms||{},admin=isAdminUser();
  const tabs=[
    ['직원근무현황','월간 근무입력',admin||!!permissions.hrAttendance],
    ['직원기본정보','직원 기본정보',admin||!!permissions.hrEmployees]
  ].filter(item=>item[2]);
  return `<div class="maint-tabs hrv1-tabs">${tabs.map(item=>`<button data-hr-view="${item[0]}" class="${active===item[0]?'active':''}">${item[1]}</button>`).join('')}</div>`;
}
