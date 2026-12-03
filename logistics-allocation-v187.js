
// BP ONE 물류비 재설계 V187
(function(){
  const V187 = 'V187';
  const AUTO_CODES = new Set(['DIRECT_TRANSPORT','INVENTORY_MOVE']);
  const KNOWN_CODES = new Set([
    'DIRECT_TRANSPORT','INVENTORY_MOVE','SONGAK_STORAGE','AJ_PALLET',
    'UNICORE_ED','UNICORE_NB','UNICORE_SSG','UNICORE_MADANG','UNICORE_COMMON'
  ]);

  function esc(v){ return maintEsc(String(v ?? '')); }
  function money(v){ return Math.round(+v||0).toLocaleString('ko-KR')+'원'; }
  function monthOf(r){ return String(r?.month || r?.date || '').slice(0,7); }
  function norm(v){
    return String(v||'').normalize('NFKC').replace(/\s+/g,'')
      .replace(/[()\[\]{}_\-]/g,'').toUpperCase();
  }
  function groupName(code){
    return (LOGISTICS_ALLOCATION_GROUPS_V185.find(x=>x.code===code)||{}).name||code||'기타';
  }
  function isHwain(r){
    const name=String(r?.providerName||'').replace(/\s/g,'');
    return String(r?.providerCode||'')==='LOG-001'||name==='화인산업'||name==='화인운수';
  }
  function isInventory(r){
    return r?.costType==='TRANSPORT' &&
      /재고이동|송악이전|송악\/이천|창고이동|센터간이동/.test(
        [r.category,r.centerName,r.destination,r.routeText,r.description,r.note].join(' ')
      );
  }
  function uniqueRows(rows){
    const seen=new Set();
    return (rows||[]).filter(r=>{
      const key=String(r?.id||r?.sourceKey||r?.recordId||'');
      if(!key)return true;
      if(seen.has(key))return false;
      seen.add(key);
      return true;
    });
  }
  function itemList(cfg){
    return (cfg.items||[]).filter(x=>x&&x.active!==false&&x.name);
  }
  function settings(cfg){
    const current=cfg.logisticsAllocationSettings&&typeof cfg.logisticsAllocationSettings==='object'
      ?cfg.logisticsAllocationSettings:{};
    const base=ensureLogisticsAllocationDefaultsV185(cfg);
    base.version=2;
    base.itemMappings=Array.isArray(current.itemMappings)?current.itemMappings:[];
    base.closings=current.closings&&typeof current.closings==='object'?current.closings:{};
    cfg.logisticsAllocationSettings=base;
    return base;
  }
  function resolveItem(rawName,cfg){
    const raw=String(rawName||'').trim();
    if(!raw)return null;
    const items=itemList(cfg);
    const set=settings(cfg);
    const mapped=(set.itemMappings||[]).find(x=>
      x.active!==false && norm(x.rawName)===norm(raw)
    );
    if(mapped){
      const hit=items.find(x=>String(x.code||'')===String(mapped.itemCode||'')||String(x.name)===String(mapped.itemName||''));
      if(hit)return hit;
    }
    let hit=items.find(x=>String(x.name)===raw||String(x.code||'')===raw);
    if(hit)return hit;
    // 깨진 문자나 특수기호가 포함된 이름은 자동 추정하지 않음
    if(/[�◆◇■□]/.test(raw))return null;
    const n=norm(raw);
    const same=items.filter(x=>norm(x.name)===n||norm(x.code)===n);
    return same.length===1?same[0]:null;
  }
  function channelMeta(ch,cfg){
    return logisticsAllocationChannelMetaV185(ch,cfg);
  }
  function shipmentData(month,cfg,allDaily){
    const range=logisticsAllocationRangeV185(month);
    const channels=(cfg.channelDefs||[]).filter(x=>x.active!==false);
    const lines=[];
    const unknownMap=new Map();

    (allDaily||[]).filter(r=>r&&r.date>=range.start&&r.date<=range.end).forEach(rec=>{
      (rec.outItems||[]).forEach(row=>{
        channels.forEach(ch=>{
          const qty=+row[ch.name]||0;
          if(!(qty>0))return;
          const meta=channelMeta(ch,cfg);
          const item=resolveItem(row.name,cfg);
          if(!item){
            const key=[row.name,meta.groupCode,meta.centerName].join('|');
            const u=unknownMap.get(key)||{
              rawName:String(row.name||'품목명 없음'),
              groupCode:meta.groupCode,groupName:meta.groupName,
              centerName:meta.centerName,qtyEa:0,reason:'품목마스터 미연결'
            };
            u.qtyEa+=qty;
            unknownMap.set(key,u);
            return;
          }
          const plt=+toPlt(item.name,qty,cfg)||0;
          if(!(plt>0)){
            const key=[row.name,meta.groupCode,meta.centerName,'PLT'].join('|');
            const u=unknownMap.get(key)||{
              rawName:String(row.name),groupCode:meta.groupCode,groupName:meta.groupName,
              centerName:meta.centerName,qtyEa:0,reason:'PLT 환산기준 없음'
            };
            u.qtyEa+=qty;
            unknownMap.set(key,u);
            return;
          }
          lines.push({
            date:rec.date,channelCode:meta.channelCode,channelName:meta.channelName,
            groupCode:meta.groupCode,groupName:meta.groupName,centerName:meta.centerName,
            unicore:meta.unicore===true,direct:meta.direct===true,
            itemCode:item.code||item.name,itemName:item.name,
            productGroup:logisticsAllocationProductGroupV185(item),
            qtyEa:qty,qtyPlt:plt,boxEa:+item.boxEa||0,
            palletEa:+cfg.palletEa?.[item.name]||+item.palletEa||0
          });
        });
      });
    });
    return {lines,unknown:[...unknownMap.values()]};
  }
  function aggregateLines(lines){
    const map=new Map();
    (lines||[]).forEach(x=>{
      const key=[x.groupCode,x.centerName,x.itemCode].join('|');
      const row=map.get(key)||{...x,qtyEa:0,qtyPlt:0,costs:{},accuracies:{}};
      row.qtyEa+=+x.qtyEa||0;
      row.qtyPlt+=+x.qtyPlt||0;
      map.set(key,row);
    });
    return map;
  }
  function latestManual(rows,month,code){
    return (rows||[]).filter(r=>
      monthOf(r)===month&&r.sourceType==='MONTHLY_ALLOCATION'&&
      r.allocationCode===code&&r.allocationVersion===V187
    ).sort((a,b)=>String(b.updatedAt||b.date||'').localeCompare(String(a.updatedAt||a.date||'')))[0]||null;
  }
  function purchaseAmount(purchases,materialCode){
    if(!materialCode)return 0;
    return Math.round((purchases||[]).filter(p=>String(p.materialCode||'')===String(materialCode))
      .reduce((s,p)=>s+(Number.isFinite(+p.amount)?+p.amount:(+p.qty||0)*(+p.price||0)),0));
  }
  function sourceAmounts(month,cfg,costRows,purchases,directRows,inventoryRows){
    const set=settings(cfg),out={};
    out.DIRECT_TRANSPORT={
      item:set.costItems.find(x=>x.code==='DIRECT_TRANSPORT'),
      amount:Math.round(directRows.reduce((s,r)=>s+(+r.supplyAmount||0),0)),
      source:'화인산업 운송원장',record:null
    };
    out.INVENTORY_MOVE={
      item:set.costItems.find(x=>x.code==='INVENTORY_MOVE'),
      amount:Math.round(inventoryRows.reduce((s,r)=>s+(+r.supplyAmount||0),0)),
      source:'화인산업 재고이동 원장',record:null
    };
    set.costItems.filter(x=>x.active!==false&&!AUTO_CODES.has(x.code)).forEach(item=>{
      const manual=latestManual(costRows,month,item.code);
      const purchase=purchaseAmount(purchases,item.purchaseMaterialCode);
      let amount=0,source='미입력';
      if(manual){
        amount=+manual.supplyAmount||0;
        source='월별 수기입력';
      }else if(purchase>0){
        amount=purchase;
        source='매입내역 자동연결';
      }
      out[item.code]={item,amount:Math.round(amount),source,record:manual};
    });
    return out;
  }
  function recordGroup(r){
    return logisticsAllocationInferGroupV185(
      [r.category,r.centerName,r.destination,r.routeText].join(' ')
    );
  }
  function centerMatch(a,b){
    const x=logisticsAllocationNormV185(a),y=logisticsAllocationNormV185(b);
    return !!x&&!!y&&(x===y||x.includes(y)||y.includes(x));
  }
  function recordEligibleLines(record,shipmentLines,cfg){
    const group=recordGroup(record);
    const center=record.centerName||record.destination||record.routeText||'';
    let candidates=shipmentLines.filter(x=>x.groupCode===group&&centerMatch(x.centerName,center));

    if(Array.isArray(record.shipmentItems)&&record.shipmentItems.length){
      const codes=new Set();
      record.shipmentItems.forEach(x=>{
        const item=resolveItem(x.item,cfg);
        if(item)codes.add(String(item.code||item.name));
      });
      const exact=candidates.filter(x=>codes.has(String(x.itemCode)));
      if(exact.length)return exact;
    }
    if(candidates.length)return candidates;

    const generic=!center||norm(center)===norm(record.category)||/대리점\/유통|전체/.test(center);
    if(generic&&['CU','EMART','DEALER'].includes(group)){
      return shipmentLines.filter(x=>x.groupCode===group);
    }
    return [];
  }
  function allocate(amount,eligible,code,accuracy,result,unallocated){
    amount=Math.round(+amount||0);
    if(!amount)return;
    const grouped=new Map();
    (eligible||[]).filter(x=>x.qtyPlt>0).forEach(x=>{
      const key=[x.groupCode,x.centerName,x.itemCode].join('|');
      const g=grouped.get(key)||{...x,qtyEa:0,qtyPlt:0};
      g.qtyEa+=+x.qtyEa||0; g.qtyPlt+=+x.qtyPlt||0;
      grouped.set(key,g);
    });
    const rows=[...grouped.values()],den=rows.reduce((s,x)=>s+x.qtyPlt,0);
    if(!(den>0)){
      unallocated.push({code,amount,reason:'배부대상 출고 PLT 없음'});
      return;
    }
    let assigned=0;
    rows.forEach((line,i)=>{
      const value=i===rows.length-1?amount-assigned:Math.round(amount*line.qtyPlt/den);
      assigned+=value;
      const key=[line.groupCode,line.centerName,line.itemCode].join('|');
      const row=result.get(key)||{...line,qtyEa:+line.qtyEa||0,qtyPlt:+line.qtyPlt||0,costs:{},accuracies:{}};
      row.costs[code]=(row.costs[code]||0)+value;
      row.accuracies[code]=accuracy;
      result.set(key,row);
    });
  }
  function eligibleForItem(item,shipmentLines){
    if(item.scopeType==='GROUP')return shipmentLines.filter(x=>x.groupCode===item.scopeValue);
    if(item.scopeType==='UNICORE_ALL')return shipmentLines.filter(x=>x.unicore);
    if(item.scopeType==='CENTER')return shipmentLines.filter(x=>centerMatch(x.centerName,item.scopeValue));
    return shipmentLines;
  }
  function itemSummary(rows){
    const map=new Map();
    rows.forEach(row=>{
      const key=String(row.itemCode);
      const x=map.get(key)||{
        itemCode:row.itemCode,itemName:row.itemName,productGroup:row.productGroup,
        boxEa:row.boxEa,palletEa:row.palletEa,qtyEa:0,qtyPlt:0,costs:{}
      };
      x.qtyEa+=+row.qtyEa||0;x.qtyPlt+=+row.qtyPlt||0;
      Object.entries(row.costs||{}).forEach(([code,value])=>x.costs[code]=(x.costs[code]||0)+(+value||0));
      map.set(key,x);
    });
    return [...map.values()].map(x=>{
      x.totalCost=Object.values(x.costs).reduce((s,v)=>s+(+v||0),0);
      x.eaCost=x.qtyEa?x.totalCost/x.qtyEa:0;
      x.boxCost=x.boxEa?x.eaCost*x.boxEa:0;
      x.pltCost=x.qtyPlt?x.totalCost/x.qtyPlt:0;
      return x;
    }).sort((a,b)=>a.itemName.localeCompare(b.itemName,'ko'));
  }
  async function loadModel(month){
    const range=logisticsAllocationRangeV185(month);
    const [cfg,rawCosts,purchases,allDaily,routes]=await Promise.all([
      loadConfig(),fetchLogisticsCosts(range.start,range.end,true),
      fetchMaterialPurchases(range.start,range.end,true),loadAllRecords(),fetchLogisticsRoutes()
    ]);
    const classified=logisticsClassifiedRows(
      uniqueRows(logisticsOperationalRowsV56(rawCosts)),routes||[]
    );

    // 물류운송 현황 화면과 완전히 동일한 기준으로 월 운송금액 집계
    const monthTransportRows=classified.filter(r=>
      monthOf(r)===month&&r.costType==='TRANSPORT'&&
      r.sourceType!=='MONTHLY_ALLOCATION'
    );
    const dashboardGroups=logisticsDashboardGroupsV56(monthTransportRows,[]);

    const groupKind=value=>{
      const text=String(value||'').replace(/\s/g,'');
      if(text==='CU')return 'CU';
      if(text==='E-24'||text==='EM24'||text==='이마트24')return 'EMART';
      if(/대리점|유통/.test(text))return 'DEALER';
      if(/재고이동/.test(text))return 'INVENTORY';
      return 'OTHER';
    };

    const groupRows=dashboardGroups.map((g,index)=>({
      id:`DASHBOARD_GROUP|${month}|${index}`,
      date:range.end,month,providerCode:'LOG-001',providerName:'화인산업',
      costType:'TRANSPORT',category:g.category,centerName:g.centerName,
      destination:g.centerName,routeText:g.centerName,
      tripCount:+g.tripCount||0,palletQty:+g.palletQty||0,
      supplyAmount:+g.supplyAmount||0,
      sourceType:'DASHBOARD_MONTH_GROUP'
    }));

    const directRows=groupRows.filter(r=>['CU','EMART','DEALER'].includes(groupKind(r.category)));
    const inventoryRows=groupRows.filter(r=>groupKind(r.category)==='INVENTORY');
    const unclassifiedLedger=groupRows.filter(r=>groupKind(r.category)==='OTHER');
    const ledger=[...directRows,...inventoryRows,...unclassifiedLedger];
    const shipments=shipmentData(month,cfg,allDaily);
    const result=aggregateLines(shipments.lines);
    const source=sourceAmounts(month,cfg,classified,purchases,directRows,inventoryRows);
    const unallocated=[];

    directRows.forEach(r=>{
      allocate(+r.supplyAmount||0,recordEligibleLines(r,shipments.lines,cfg),
        'DIRECT_TRANSPORT','센터 직접배부',result,unallocated);
    });
    allocate(source.INVENTORY_MOVE?.amount||0,shipments.lines,
      'INVENTORY_MOVE','전체 출고 PLT 추정배부',result,unallocated);

    settings(cfg).costItems.filter(x=>x.active!==false&&!AUTO_CODES.has(x.code)).forEach(item=>{
      const src=source[item.code];
      if(src&&src.amount>0){
        allocate(src.amount,eligibleForItem(item,shipments.lines),
          item.code,item.accuracy||'자동배부',result,unallocated);
      }
    });

    const rows=[...result.values()].map(x=>{
      x.totalCost=Object.values(x.costs||{}).reduce((s,v)=>s+(+v||0),0);
      return x;
    }).sort((a,b)=>String(a.groupName).localeCompare(String(b.groupName),'ko')||
      String(a.centerName).localeCompare(String(b.centerName),'ko')||
      String(a.itemName).localeCompare(String(b.itemName),'ko'));

    const inputTotal=Object.values(source).reduce((s,x)=>s+(+x.amount||0),0);
    const allocatedTotal=rows.reduce((s,x)=>s+x.totalCost,0);
    const unallocatedAmount=unallocated.reduce((s,x)=>s+(+x.amount||0),0);
    const ledgerTotal=ledger.reduce((s,r)=>s+(+r.supplyAmount||0),0);
    return {
      month,cfg,costRows:classified,purchases,shipmentLines:shipments.lines,
      unknown:shipments.unknown,directRows,inventoryRows,unclassifiedLedger,
      source,rows,itemRows:itemSummary(rows),unallocated,
      directTotal:source.DIRECT_TRANSPORT?.amount||0,
      inventoryTotal:source.INVENTORY_MOVE?.amount||0,
      ledgerTotal,inputTotal,allocatedTotal,unallocatedAmount,
      difference:inputTotal-allocatedTotal-unallocatedAmount,
      shipmentEa:shipments.lines.reduce((s,x)=>s+x.qtyEa,0),
      shipmentPlt:shipments.lines.reduce((s,x)=>s+x.qtyPlt,0)
    };
  }
  function cost(row,code){return Math.round(row?.costs?.[code]||0);}
  function unicore(row){
    return Object.entries(row?.costs||{}).filter(([code])=>code.startsWith('UNICORE_'))
      .reduce((s,[,v])=>s+(+v||0),0);
  }
  function otherCost(row){
    return Object.entries(row?.costs||{}).filter(([code])=>!KNOWN_CODES.has(code))
      .reduce((s,[,v])=>s+(+v||0),0);
  }
  function tabs(active){
    return `<div class="logistics-allocation-tabs">
      <button class="${active==='close'?'active':''}" data-lg187-view="물류비배분">월별 마감</button>
      <button class="${active==='result'?'active':''}" data-lg187-view="품목별물류원가">배분결과</button>
      <button class="${active==='mapping'?'active':''}" data-lg187-view="물류비품목매핑">품목 매핑검증</button>
      <button class="${active==='settings'?'active':''}" data-lg187-view="물류비배분설정">기초설정</button>
      <button data-lg187-purchase>매입입력</button>
    </div>`;
  }
  function bindTabs(main){
    main.querySelectorAll('[data-lg187-view]').forEach(b=>b.onclick=()=>{
      state.view=b.dataset.lg187View;render();
    });
    main.querySelectorAll('[data-lg187-purchase]').forEach(b=>b.onclick=()=>{
      state.view='부자재매입';render();
    });
  }
  function sourceBadge(src,amount){
    if(amount>0)return `<span class="lg187-badge ok">${esc(src)}</span>`;
    return `<span class="lg187-badge zero">미입력 · 계산제외</span>`;
  }
  function groupDirectSummary(rows){
    const map=new Map();
    rows.forEach(r=>{
      const group=recordGroup(r),center=r.centerName||r.destination||r.routeText||'미분류';
      const key=[group,center].join('|');
      const x=map.get(key)||{group,center,trips:0,plt:0,amount:0};
      x.trips+=+r.tripCount||1;x.plt+=+r.palletQty||0;x.amount+=+r.supplyAmount||0;
      map.set(key,x);
    });
    return [...map.values()].sort((a,b)=>a.group.localeCompare(b.group)||a.center.localeCompare(b.center,'ko'));
  }
  async function saveMonthlyInputs(main,model){
    const set=settings(model.cfg),range=logisticsAllocationRangeV185(model.month);
    const changed=[];
    for(const input of main.querySelectorAll('[data-lg187-amount]')){
      const code=input.dataset.lg187Amount,item=set.costItems.find(x=>x.code===code);
      if(!item)continue;
      const raw=input.value.trim(),current=model.source[code]||{};
      if(!raw){
        continue;
      }
      const amount=numVal(input);
      if(!current.record&&amount===current.amount)continue;
      const record={
        ...(current.record||{}),id:current.record?.id||'',date:range.end,month:model.month,
        providerCode:item.providerCode,providerName:item.providerName,
        costType:item.costType,costTypeName:logisticsTypeName(item.costType),
        allocationCode:item.code,allocationName:item.name,allocationBasis:item.basis,
        allocationScopeType:item.scopeType,allocationScopeValue:item.scopeValue,
        quantity:1,unit:'월',unitPrice:amount,baseAmount:amount,commission:0,
        supplyAmount:amount,vat:Math.round(amount*.1),totalAmount:amount+Math.round(amount*.1),
        routeText:`${model.month} ${item.name}`,description:`${model.month} ${item.name}`,
        sourceType:'MONTHLY_ALLOCATION',sourceGroup:`MONTHLY_ALLOCATION_V187_${model.month}`,
        sourceKey:`MONTHALLOC_V187|${model.month}|${item.code}`,
        allocationVersion:V187,note:'월별 물류비 마감 입력',
        updatedAt:new Date().toISOString()
      };
      await saveLogisticsCostApi(record);
      changed.push(code);
    }
    if(changed.length){
      delete set.closings[model.month];
      model.cfg.logisticsAllocationSettings=set;
      await saveConfig(model.cfg);
      logisticsCache=null;materialPurchaseCache=null;cache=null;
    }
    return changed;
  }

  renderLogisticsAllocationInputV185=async function(main){
    const month=state.logisticsAllocationMonth||todayStr().slice(0,7);
    const model=await loadModel(month),set=settings(model.cfg);
    const extras=set.costItems.filter(x=>x.active!==false&&!AUTO_CODES.has(x.code));
    const directGroups=groupDirectSummary(model.directRows);
    const extraTotal=extras.reduce((s,x)=>s+(model.source[x.code]?.amount||0),0);
    const closing=set.closings?.[month];
    const changedAfterClose=closing&&(+closing.inputTotal||0)!==model.inputTotal;
    const canClose=!model.unknown.length&&!model.unclassifiedLedger.length&&
      !model.unallocated.length&&Math.abs(model.difference)<=1;

    main.innerHTML=`<div class="logistics-page logistics-allocation-page lg187-page">
      ${logisticsPageHeader('월별 물류비 마감',
        '자동원장과 현재월 입력비용을 분리하고, 실제 입력된 금액만 품목별로 배분합니다.',
        `<button class="btn ghost" id="lg187Reload">원장 다시 불러오기</button>
         <button class="btn" id="lg187Close">${closing&&!changedAfterClose?'마감 완료':'월 비용 마감'}</button>`)}
      ${tabs('close')}
      <div class="logistics-allocation-note"><b>${esc(month)} 계산기준</b> ·
        직접운송비는 화인산업 원장 중 재고이동을 제외한 금액이며,
        송악·AJ·유니코어는 해당 월 매입 또는 수기입력이 있을 때만 계산합니다.</div>
      <div class="filter-toolbar">
        <div class="filter-control"><label class="filter-label">기준월</label>
          <input id="lg187Month" type="month" value="${esc(month)}"></div>
        <div class="lg187-close-state">
          ${closing&&!changedAfterClose?'<span class="lg187-badge ok">마감완료</span>':
            changedAfterClose?'<span class="lg187-badge warn">마감 후 금액변경</span>':
            '<span class="lg187-badge zero">검토중</span>'}
        </div>
      </div>
      <div class="logistics-allocation-kpi lg187-kpi">
        <div><span>화인산업 원장</span><b>${money(model.ledgerTotal)}</b><small>직접운송 + 재고이동</small></div>
        <div><span>직접운송비</span><b>${money(model.directTotal)}</b><small>CU·이마트·대리점</small></div>
        <div><span>재고이동비</span><b>${money(model.inventoryTotal)}</b><small>전체 출고 PLT 배분</small></div>
        <div><span>추가 입력비용</span><b>${money(extraTotal)}</b><small>송악·AJ·유니코어</small></div>
        <div><span>최종 배부금액</span><b>${money(model.inputTotal)}</b><small>배분차이 ${money(model.difference)}</small></div>
      </div>
      ${model.unclassifiedLedger.length?`<div class="logistics-allocation-note lg187-warning">
        <b>원장 미분류 ${model.unclassifiedLedger.length}건</b> · 직접운송·재고이동 구분을 확인해야 마감할 수 있습니다.</div>`:''}
      ${model.unknown.length?`<div class="logistics-allocation-note lg187-warning">
        <b>미매핑 품목 ${model.unknown.length}건</b> · 비용계산에서 제외되어 있습니다.
        <button class="btn ghost compact" id="lg187GoMapping">품목 매핑검증</button></div>`:''}
      <div class="card"><div class="section-head"><h2><span class="dot"></span>직접운송·재고이동 자동집계</h2>
        <span>화인산업 공급가액</span></div>
        <div class="table-scroll"><table class="rep-table lg187-close-table">
          <thead><tr><th>비용항목</th><th>출고그룹</th><th>센터·노선</th><th>운행</th><th>PLT</th>
            <th>공급가액</th><th>배부기준</th><th>상태</th></tr></thead>
          <tbody>
            ${directGroups.length?directGroups.map(x=>`<tr>
              <td>직접운송비</td><td>${esc(groupName(x.group))}</td><td class="name">${esc(x.center)}</td>
              <td>${fmtNum(x.trips)}</td><td>${fmtNum(x.plt,1)}</td>
              <td><b>${money(x.amount)}</b></td><td>센터 품목 출고 PLT</td>
              <td><span class="lg187-badge auto">직접배부</span></td></tr>`).join(''):
              '<tr><td colspan="8">직접운송 원장이 없습니다.</td></tr>'}
            <tr><td>재고이동비</td><td>전체</td><td class="name">화인산업 재고이동 원장</td>
              <td>${fmtNum(model.inventoryRows.reduce((s,r)=>s+(+r.tripCount||1),0))}</td>
              <td>${fmtNum(model.inventoryRows.reduce((s,r)=>s+(+r.palletQty||0),0),1)}</td>
              <td><b>${money(model.inventoryTotal)}</b></td><td>전체 판매출고 PLT</td>
              <td><span class="lg187-badge estimate">추정배부</span></td></tr>
            <tr class="lg187-total"><td colspan="5">화인산업 원장 합계</td>
              <td>${money(model.ledgerTotal)}</td><td colspan="2">
              ${model.unclassifiedLedger.length?'미분류 확인 필요':'원장 분리 검증 일치'}</td></tr>
          </tbody></table></div></div>
      <div class="card"><div class="section-head"><h2><span class="dot"></span>현재월 추가비용</h2>
        <span>미입력은 0원·계산제외</span></div>
        <div class="table-scroll"><table class="rep-table lg187-input-table">
          <thead><tr><th>거래처</th><th>비용항목</th><th>대상범위</th><th>배부기준</th>
            <th>공급가액</th><th>금액 출처</th><th>계산상태</th></tr></thead>
          <tbody>${extras.map(item=>{const src=model.source[item.code]||{amount:0,source:'미입력'};
            return`<tr><td>${esc(item.providerName)}</td><td class="name">${esc(item.name)}</td>
              <td>${esc(logisticsAllocationScopeLabelV185(item))}</td>
              <td>${esc(item.basis==='ALL_SHIPMENT_PLT'?'전체 출고 PLT':
                item.basis==='UNICORE_SHIPMENT_PLT'?'유니코어 전체 출고 PLT':
                item.basis==='CENTER_ITEM_PLT'?'센터 품목 출고 PLT':'해당 그룹 출고 PLT')}</td>
              <td><input class="amount-input" data-lg187-amount="${esc(item.code)}"
                value="${src.amount?src.amount.toLocaleString():''}" placeholder="공급가액 입력"></td>
              <td>${sourceBadge(src.source,src.amount)}<small>${esc(item.purchaseMaterialCode||'-')}</small></td>
              <td><span class="lg187-badge ${src.amount?'ok':'zero'}">${src.amount?'계산포함':'계산제외'}</span></td></tr>`}).join('')}</tbody>
        </table></div>
        <div class="actions"><button class="btn ghost" id="lg187Purchase">매입입력 열기</button>
          <button class="btn" id="lg187Save">현재월 비용 저장</button></div></div>
      <div class="logistics-allocation-note"><b>검산</b> · 입력금액 ${money(model.inputTotal)}
        = 배분금액 ${money(model.allocatedTotal)} + 미배부 ${money(model.unallocatedAmount)}
        · 차이 <b>${money(model.difference)}</b></div>
    </div>`;

    main.querySelectorAll('[data-lg187-amount]').forEach(attachCommaInput);
    bindTabs(main);
    document.getElementById('lg187Month').onchange=e=>{state.logisticsAllocationMonth=e.target.value;render();};
    document.getElementById('lg187Reload').onclick=()=>{logisticsCache=null;materialPurchaseCache=null;cache=null;render();};
    document.getElementById('lg187Purchase').onclick=()=>{state.view='부자재매입';render();};
    const go=document.getElementById('lg187GoMapping');if(go)go.onclick=()=>{state.view='물류비품목매핑';render();};
    document.getElementById('lg187Save').onclick=async()=>{
      const btn=document.getElementById('lg187Save');btn.disabled=true;btn.textContent='저장 중...';
      try{
        const changed=await saveMonthlyInputs(main,model);
        toast(changed.length?'현재월 물류비를 저장했습니다.':'변경된 수기금액이 없습니다.');
        render();
      }catch(e){toast('⚠️ '+(e.message||e));btn.disabled=false;btn.textContent='현재월 비용 저장';}
    };
    document.getElementById('lg187Close').onclick=async()=>{
      if(closing&&!changedAfterClose){toast('이미 마감된 월입니다.');return;}
      if(!canClose){
        toast(model.unknown.length?'미매핑 품목을 먼저 처리해주세요.':
          model.unclassifiedLedger.length?'화인산업 원장 미분류 항목을 먼저 확인해주세요.':
          model.unallocated.length?'미배부 비용을 먼저 확인해주세요.':'입력·배분 차이를 확인해주세요.');
        return;
      }
      if(!confirm(`${month} 물류비를 ${money(model.inputTotal)}으로 마감할까요?`))return;
      const cfg=await loadConfig(),s=settings(cfg);
      s.closings[month]={
        status:'CLOSED',closedAt:new Date().toISOString(),
        closedBy:currentUser?.username||'',inputTotal:model.inputTotal,
        allocatedTotal:model.allocatedTotal,shipmentPlt:model.shipmentPlt
      };
      cfg.logisticsAllocationSettings=s;
      await saveConfig(cfg);cache=null;
      toast('월별 물류비 마감을 완료했습니다.');render();
    };
  };

  renderLogisticsAllocationResultV185=async function(main){
    const month=state.logisticsAllocationMonth||todayStr().slice(0,7);
    const model=await loadModel(month);
    const groups=[...new Set(model.rows.map(x=>x.groupCode))];
    const centers=[...new Set(model.rows.map(x=>x.centerName))];
    const productGroups=[...new Set(model.rows.map(x=>x.productGroup))];
    const itemOptions=itemSummary(model.rows);
    if(state.logisticsAllocationItem&&!itemOptions.some(x=>String(x.itemCode)===String(state.logisticsAllocationItem))){
      state.logisticsAllocationItem='';
    }
    const selectedRows=model.rows.filter(x=>
      (!state.logisticsAllocationGroup||x.groupCode===state.logisticsAllocationGroup)&&
      (!state.logisticsAllocationCenter||x.centerName===state.logisticsAllocationCenter)&&
      (!state.logisticsAllocationProductGroup||x.productGroup===state.logisticsAllocationProductGroup)&&
      (!state.logisticsAllocationItem||String(x.itemCode)===String(state.logisticsAllocationItem))
    );
    const items=itemSummary(selectedRows);
    const selectedTotal=selectedRows.reduce((s,x)=>s+x.totalCost,0);
    const selectedEa=selectedRows.reduce((s,x)=>s+x.qtyEa,0);
    const selectedPlt=selectedRows.reduce((s,x)=>s+x.qtyPlt,0);

    const itemRow=x=>`<tr><td class="name"><b>${esc(x.itemName)}</b></td><td>${esc(x.productGroup)}</td>
      <td>${fmtNum(x.qtyEa)}</td><td>${fmtNum(x.qtyPlt,2)}</td>
      <td>${cost(x,'DIRECT_TRANSPORT').toLocaleString()}</td>
      <td>${cost(x,'INVENTORY_MOVE').toLocaleString()}</td>
      <td>${cost(x,'SONGAK_STORAGE').toLocaleString()}</td>
      <td>${cost(x,'AJ_PALLET').toLocaleString()}</td>
      <td>${Math.round(unicore(x)).toLocaleString()}</td>
      <td>${Math.round(otherCost(x)).toLocaleString()}</td>
      <td class="money">${Math.round(x.totalCost).toLocaleString()}</td>
      <td class="unit-cost">${fmtNum(x.eaCost,2)}원</td>
      <td>${x.boxEa?fmtNum(x.boxCost,2)+'원':'-'}</td>
      <td>${fmtNum(x.pltCost,0)}원</td></tr>`;

    main.innerHTML=`<div class="logistics-page logistics-allocation-page lg187-page">
      ${logisticsPageHeader('품목별 물류원가',
        '실제 입력된 비용만 센터·품목 출고 PLT로 배분하여 EA·BOX·PLT당 원가를 계산합니다.',
        `<button class="btn ghost" id="lg187Excel">엑셀 저장</button>
         <button class="btn" id="lg187GoClose">월별 마감</button>`)}
      ${tabs('result')}
      <div class="logistics-allocation-note"><b>비용표시 기준</b> ·
        ‘공통배부비’와 ‘센터·품목 총액’은 삭제하고 직접운송·재고이동·송악·AJ·유니코어를 각각 표시합니다.</div>
      ${model.unknown.length?`<div class="logistics-allocation-note lg187-warning">
        미매핑 품목 ${model.unknown.length}건은 결과에서 제외되었습니다.
        <button class="btn ghost compact" id="lg187ResultMapping">매핑검증</button></div>`:''}
      <div class="filter-toolbar">
        <div class="filter-control"><label class="filter-label">기준월</label><input id="lg187ResultMonth" type="month" value="${esc(month)}"></div>
        <div class="filter-control"><label class="filter-label">출고그룹</label><select id="lg187Group"><option value="">전체</option>
          ${groups.map(x=>`<option value="${esc(x)}" ${state.logisticsAllocationGroup===x?'selected':''}>${esc(groupName(x))}</option>`).join('')}</select></div>
        <div class="filter-control"><label class="filter-label">센터</label><select id="lg187Center"><option value="">전체 센터</option>
          ${centers.map(x=>`<option value="${esc(x)}" ${state.logisticsAllocationCenter===x?'selected':''}>${esc(x)}</option>`).join('')}</select></div>
        <div class="filter-control"><label class="filter-label">품목군</label><select id="lg187ProductGroup"><option value="">전체</option>
          ${productGroups.map(x=>`<option value="${esc(x)}" ${state.logisticsAllocationProductGroup===x?'selected':''}>${esc(x)}</option>`).join('')}</select></div>
        <div class="filter-control"><label class="filter-label">품목</label><select id="lg187Item"><option value="">전체 품목</option>
          ${itemOptions.map(x=>`<option value="${esc(x.itemCode)}" ${String(state.logisticsAllocationItem)===String(x.itemCode)?'selected':''}>${esc(x.itemName)}</option>`).join('')}</select></div>
      </div>
      <div class="logistics-allocation-kpi lg187-kpi">
        <div><span>입력 물류비</span><b>${money(model.inputTotal)}</b><small>공급가액</small></div>
        <div><span>전체 배분금액</span><b>${money(model.allocatedTotal)}</b><small>차이 ${money(model.difference)}</small></div>
        <div><span>조회 출고량</span><b>${fmtNum(selectedPlt,1)} PLT</b><small>${fmtNum(selectedEa)} EA</small></div>
        <div><span>조회 총 물류비</span><b>${money(selectedTotal)}</b><small>선택조건 합계</small></div>
        <div><span>평균 1EA</span><b>${fmtNum(selectedEa?selectedTotal/selectedEa:0,2)}원</b><small>가중평균</small></div>
      </div>
      <div class="card"><div class="section-head"><h2><span class="dot"></span>품목별 배분결과</h2><span>${esc(month)} · 공급가액</span></div>
        <div class="table-scroll"><table class="rep-table lg187-result-table">
          <thead><tr><th>품목</th><th>품목군</th><th>출고 EA</th><th>출고 PLT</th>
            <th>직접운송비</th><th>재고이동비</th><th>송악 보관료</th><th>AJ 파렛트</th>
            <th>유니코어</th><th>기타 물류비</th><th>총 물류비</th><th>1EA당</th><th>BOX당</th><th>PLT당</th></tr></thead>
          <tbody>${items.length?items.map(itemRow).join(''):'<tr><td colspan="14">조회 결과가 없습니다.</td></tr>'}
            <tr class="lg187-total"><td colspan="10">조회 합계</td><td>${money(selectedTotal)}</td><td colspan="3">정상 배분</td></tr>
          </tbody></table></div></div>
      <div class="card"><div class="section-head"><h2><span class="dot"></span>센터별 품목 상세</h2><span>실제 비용항목별 표시</span></div>
        <div class="table-scroll"><table class="rep-table lg187-center-table">
          <thead><tr><th>그룹</th><th>센터</th><th>품목</th><th>출고 EA</th><th>출고 PLT</th>
            <th>직접운송비</th><th>재고이동비</th><th>송악</th><th>AJ</th><th>유니코어</th>
            <th>기타</th><th>총 물류비</th><th>1EA당</th></tr></thead>
          <tbody>${selectedRows.length?selectedRows.map(x=>`<tr>
            <td>${esc(x.groupName||groupName(x.groupCode))}</td><td>${esc(x.centerName)}</td><td class="name">${esc(x.itemName)}</td>
            <td>${fmtNum(x.qtyEa)}</td><td>${fmtNum(x.qtyPlt,2)}</td>
            <td>${cost(x,'DIRECT_TRANSPORT').toLocaleString()}</td><td>${cost(x,'INVENTORY_MOVE').toLocaleString()}</td>
            <td>${cost(x,'SONGAK_STORAGE').toLocaleString()}</td><td>${cost(x,'AJ_PALLET').toLocaleString()}</td>
            <td>${Math.round(unicore(x)).toLocaleString()}</td><td>${Math.round(otherCost(x)).toLocaleString()}</td>
            <td class="money">${Math.round(x.totalCost).toLocaleString()}</td>
            <td class="unit-cost">${x.qtyEa?fmtNum(x.totalCost/x.qtyEa,2)+'원':'-'}</td></tr>`).join(''):
            '<tr><td colspan="13">센터별 배분자료가 없습니다.</td></tr>'}</tbody>
        </table></div></div>
      ${model.unallocated.length?`<div class="card"><div class="section-head"><h2><span class="dot"></span>미배부 검증</h2></div>
        <div class="table-scroll"><table class="rep-table"><tr><th>코드</th><th>금액</th><th>사유</th></tr>
          ${model.unallocated.map(x=>`<tr><td>${esc(x.code)}</td><td>${money(x.amount)}</td><td>${esc(x.reason)}</td></tr>`).join('')}
        </table></div></div>`:''}
    </div>`;

    bindTabs(main);
    document.getElementById('lg187ResultMonth').onchange=e=>{state.logisticsAllocationMonth=e.target.value;render();};
    document.getElementById('lg187Group').onchange=e=>{state.logisticsAllocationGroup=e.target.value;render();};
    document.getElementById('lg187Center').onchange=e=>{state.logisticsAllocationCenter=e.target.value;render();};
    document.getElementById('lg187ProductGroup').onchange=e=>{state.logisticsAllocationProductGroup=e.target.value;render();};
    document.getElementById('lg187Item').onchange=e=>{state.logisticsAllocationItem=e.target.value;render();};
    document.getElementById('lg187GoClose').onclick=()=>{state.view='물류비배분';render();};
    const mp=document.getElementById('lg187ResultMapping');if(mp)mp.onclick=()=>{state.view='물류비품목매핑';render();};
    document.getElementById('lg187Excel').onclick=()=>exportExcel(`블루파인_품목별물류원가_${month}`,[
      {name:'품목별',rows:[['품목','품목군','출고EA','출고PLT','직접운송','재고이동','송악','AJ','유니코어','기타','총물류비','EA당','BOX당','PLT당'],
        ...items.map(x=>[x.itemName,x.productGroup,x.qtyEa,x.qtyPlt,cost(x,'DIRECT_TRANSPORT'),cost(x,'INVENTORY_MOVE'),
          cost(x,'SONGAK_STORAGE'),cost(x,'AJ_PALLET'),unicore(x),otherCost(x),x.totalCost,x.eaCost,x.boxCost,x.pltCost])]},
      {name:'센터품목별',rows:[['그룹','센터','품목','출고EA','출고PLT','직접운송','재고이동','송악','AJ','유니코어','기타','총물류비','EA당'],
        ...selectedRows.map(x=>[x.groupName,x.centerName,x.itemName,x.qtyEa,x.qtyPlt,cost(x,'DIRECT_TRANSPORT'),
          cost(x,'INVENTORY_MOVE'),cost(x,'SONGAK_STORAGE'),cost(x,'AJ_PALLET'),unicore(x),otherCost(x),
          x.totalCost,x.qtyEa?x.totalCost/x.qtyEa:0])]}
    ]);
  };

  window.renderLogisticsAllocationMappingV187=async function(main){
    const month=state.logisticsAllocationMonth||todayStr().slice(0,7);
    const model=await loadModel(month),cfg=model.cfg,set=settings(cfg),items=itemList(cfg);
    const mappings=(set.itemMappings||[]).filter(x=>x.active!==false);

    main.innerHTML=`<div class="logistics-page logistics-allocation-page lg187-page">
      ${logisticsPageHeader('품목 매핑검증',
        '품목마스터에 연결되지 않은 출고명은 원가계산에서 제외하고 여기서만 처리합니다.',
        `<button class="btn ghost" id="lg187MappingReload">다시 검사</button>`)}
      ${tabs('mapping')}
      <div class="logistics-allocation-note lg187-warning"><b>계산 안전장치</b> ·
        미매핑 품목은 EA·PLT·비용배분에서 제외되며, 정상 품목으로 연결하기 전에는 월 마감이 차단됩니다.</div>
      <div class="filter-toolbar"><div class="filter-control"><label class="filter-label">기준월</label>
        <input id="lg187MappingMonth" type="month" value="${esc(month)}"></div></div>
      <div class="logistics-allocation-kpi lg187-kpi">
        <div><span>미매핑 항목</span><b>${model.unknown.length}개</b><small>센터·품목 기준</small></div>
        <div><span>제외 출고수량</span><b>${fmtNum(model.unknown.reduce((s,x)=>s+x.qtyEa,0))} EA</b><small>원가계산 제외</small></div>
        <div><span>등록 매핑</span><b>${mappings.length}개</b><small>자동 적용중</small></div>
        <div><span>정상 품목</span><b>${items.length}개</b><small>품목마스터</small></div>
        <div><span>마감상태</span><b>${model.unknown.length?'마감 불가':'정상'}</b><small>${model.unknown.length?'매핑 필요':'검증 완료'}</small></div>
      </div>
      <div class="card"><div class="section-head"><h2><span class="dot"></span>미매핑 출고품목</h2>
        <span>연결 전 계산제외</span></div>
        <div class="table-scroll"><table class="rep-table lg187-mapping-table">
          <thead><tr><th>출고그룹</th><th>센터</th><th>원본 품목명</th><th>출고수량</th><th>제외사유</th>
            <th>정상 품목 선택</th><th>처리</th></tr></thead>
          <tbody>${model.unknown.length?model.unknown.map((x,i)=>`<tr>
            <td>${esc(x.groupName||groupName(x.groupCode))}</td><td>${esc(x.centerName)}</td>
            <td class="name"><b>${esc(x.rawName)}</b></td><td>${fmtNum(x.qtyEa)} EA</td><td>${esc(x.reason)}</td>
            <td><select data-lg187-map-select="${i}"><option value="">정상 품목을 선택하세요</option>
              ${items.map(item=>`<option value="${esc(item.code||item.name)}">${esc(item.name)}</option>`).join('')}</select></td>
            <td><button class="btn" data-lg187-map-add="${i}">연결</button></td></tr>`).join(''):
            '<tr><td colspan="7">미매핑 품목이 없습니다.</td></tr>'}</tbody>
        </table></div></div>
      <div class="card"><div class="section-head"><h2><span class="dot"></span>등록된 품목명 매핑</h2>
        <span>${mappings.length}개</span></div>
        <div class="table-scroll"><table class="rep-table lg187-mapping-list">
          <thead><tr><th>원본 출고명</th><th>연결 품목</th><th>등록일</th><th>관리</th></tr></thead>
          <tbody>${mappings.length?mappings.map((x,i)=>`<tr>
            <td class="name">${esc(x.rawName)}</td><td>${esc(x.itemName||x.itemCode)}</td>
            <td>${esc(String(x.updatedAt||'').slice(0,10)||'-')}</td>
            <td><button class="del" data-lg187-map-del="${i}">삭제</button></td></tr>`).join(''):
            '<tr><td colspan="4">등록된 매핑이 없습니다.</td></tr>'}</tbody>
        </table></div></div>
    </div>`;

    bindTabs(main);
    document.getElementById('lg187MappingMonth').onchange=e=>{state.logisticsAllocationMonth=e.target.value;render();};
    document.getElementById('lg187MappingReload').onclick=()=>{cache=null;render();};
    main.querySelectorAll('[data-lg187-map-add]').forEach(btn=>btn.onclick=async()=>{
      const i=+btn.dataset.lg187MapAdd,u=model.unknown[i];
      const select=main.querySelector(`[data-lg187-map-select="${i}"]`),code=select.value;
      const item=items.find(x=>String(x.code||x.name)===String(code));
      if(!u||!item){toast('연결할 정상 품목을 선택해주세요.');return;}
      set.itemMappings=(set.itemMappings||[]).filter(x=>norm(x.rawName)!==norm(u.rawName));
      set.itemMappings.push({
        rawName:u.rawName,itemCode:item.code||item.name,itemName:item.name,
        active:true,updatedAt:new Date().toISOString(),updatedBy:currentUser?.username||''
      });
      delete set.closings[month];
      cfg.logisticsAllocationSettings=set;
      await saveConfig(cfg);cache=null;
      toast('품목명 매핑을 저장했습니다.');render();
    });
    main.querySelectorAll('[data-lg187-map-del]').forEach(btn=>btn.onclick=async()=>{
      const row=mappings[+btn.dataset.lg187MapDel];
      set.itemMappings=(set.itemMappings||[]).filter(x=>x!==row);
      delete set.closings[month];
      cfg.logisticsAllocationSettings=set;
      await saveConfig(cfg);cache=null;
      toast('품목명 매핑을 삭제했습니다.');render();
    });
  };

  renderLogisticsAllocationSettingsV185=async function(main){
    const cfg=await loadConfig(),set=settings(cfg);
    const suppliers=(cfg.materialSuppliers||[]).filter(x=>x.active!==false);
    const materials=(cfg.materials||[]).filter(x=>x.active!==false&&x.stockManaged===false&&x.category==='물류비');
    const channels=(cfg.channelDefs||[]).filter(x=>x.active!==false);
    const mapByChannel=new Map((set.channelMappings||[]).map(x=>[String(x.channelCode||x.channelName),x]));

    main.innerHTML=`<div class="logistics-page logistics-allocation-page lg187-page">
      ${logisticsPageHeader('물류비 기초설정',
        '신규 거래처·비용항목·출고센터가 늘어나도 원천과 배부기준을 설정해 자동 반영합니다.',
        `<button class="btn" id="lg187SettingsSave">설정 저장</button>`)}
      ${tabs('settings')}
      <div class="logistics-allocation-note"><b>설정 원칙</b> ·
        자동원장 비용과 매입·수기비용을 분리하며, 이전월 금액과 예시값은 다음 달로 승계하지 않습니다.</div>
      <div class="logistics-allocation-setting-grid">
        <div class="card"><div class="section-head"><h2><span class="dot"></span>비용항목 추가</h2><span>현재월 입력형</span></div>
          <div class="logistics-allocation-form">
            <label>비용코드<input id="lg187SetCode" value="LG-COST-${String(set.costItems.length+1).padStart(3,'0')}"></label>
            <label>비용항목명<input id="lg187SetName" placeholder="신규 물류비용"></label>
            <label>거래처<select id="lg187SetSupplier"><option value="">선택</option>
              ${suppliers.map(x=>`<option value="${esc(x.code)}">${esc(x.name)}</option>`).join('')}</select></label>
            <label>매입품목 코드<input id="lg187SetMaterialCode" value="LOG-${String(materials.length+1).padStart(3,'0')}"></label>
            <label class="full">매입품목명<input id="lg187SetMaterialName" placeholder="매입입력 화면 표시명"></label>
            <label>대상범위<select id="lg187SetScope"><option value="ALL">전체 출고</option>
              <option value="GROUP">출고그룹</option><option value="UNICORE_ALL">유니코어 전체</option>
              <option value="CENTER">센터</option></select></label>
            <label>대상값<input id="lg187SetScopeValue" placeholder="예: ED / 기흥"></label>
            <label>배부기준<select id="lg187SetBasis"><option value="ALL_SHIPMENT_PLT">전체 출고 PLT</option>
              <option value="GROUP_SHIPMENT_PLT">그룹 출고 PLT</option>
              <option value="UNICORE_SHIPMENT_PLT">유니코어 전체 PLT</option>
              <option value="CENTER_ITEM_PLT">센터 품목 PLT</option></select></label>
            <label>비용구분<select id="lg187SetCostType">${Object.entries(LOGISTICS_COST_TYPE_DEFS)
              .map(([k,v])=>`<option value="${k}">${esc(v.name)}</option>`).join('')}</select></label>
          </div><div class="actions"><button class="btn ghost" id="lg187SetAdd">비용항목 추가</button></div></div>
        <div class="card"><div class="section-head"><h2><span class="dot"></span>비용 원천·배부기준</h2><span>${set.costItems.length}개</span></div>
          <div class="table-scroll"><table class="rep-table logistics-allocation-settings-table lg187-settings-table">
            <thead><tr><th>코드</th><th>비용항목</th><th>원천방식</th><th>거래처</th><th>매입품목</th>
              <th>대상</th><th>배부기준</th><th>미입력</th><th>사용</th><th>관리</th></tr></thead>
            <tbody>${set.costItems.map((x,i)=>`<tr data-lg187-set-row="${i}">
              <td>${esc(x.code)}</td><td class="name"><input data-lg187-name value="${esc(x.name)}"></td>
              <td>${AUTO_CODES.has(x.code)?'<span class="lg187-badge auto">자동원장</span>':'<span class="lg187-badge zero">매입/수기</span>'}</td>
              <td><select data-lg187-provider ${AUTO_CODES.has(x.code)?'disabled':''}><option value="">내부·원장</option>
                ${suppliers.map(s=>`<option value="${esc(s.code)}" ${x.providerCode===s.code?'selected':''}>${esc(s.name)}</option>`).join('')}</select></td>
              <td><select data-lg187-material ${AUTO_CODES.has(x.code)?'disabled':''}><option value="">미연결</option>
                ${materials.map(m=>`<option value="${esc(m.code)}" ${x.purchaseMaterialCode===m.code?'selected':''}>${esc(m.name)}</option>`).join('')}</select></td>
              <td><select data-lg187-scope><option value="ALL" ${x.scopeType==='ALL'?'selected':''}>전체</option>
                <option value="GROUP" ${x.scopeType==='GROUP'?'selected':''}>그룹</option>
                <option value="UNICORE_ALL" ${x.scopeType==='UNICORE_ALL'?'selected':''}>유니코어 전체</option>
                <option value="CENTER" ${x.scopeType==='CENTER'?'selected':''}>센터</option></select>
                <input data-lg187-scopevalue value="${esc(x.scopeValue||'')}" placeholder="대상값"></td>
              <td><select data-lg187-basis><option value="ALL_SHIPMENT_PLT" ${x.basis==='ALL_SHIPMENT_PLT'?'selected':''}>전체 출고 PLT</option>
                <option value="GROUP_SHIPMENT_PLT" ${x.basis==='GROUP_SHIPMENT_PLT'?'selected':''}>그룹 출고 PLT</option>
                <option value="UNICORE_SHIPMENT_PLT" ${x.basis==='UNICORE_SHIPMENT_PLT'?'selected':''}>유니코어 PLT</option>
                <option value="CENTER_ITEM_PLT" ${x.basis==='CENTER_ITEM_PLT'?'selected':''}>센터 품목 PLT</option></select></td>
              <td>${AUTO_CODES.has(x.code)?'-':'0원·제외'}</td>
              <td><input type="checkbox" data-lg187-active ${x.active!==false?'checked':''}></td>
              <td>${AUTO_CODES.has(x.code)?'-':`<button class="del" data-lg187-set-del="${i}">삭제</button>`}</td></tr>`).join('')}</tbody>
          </table></div></div>
      </div>
      <div class="card"><div class="section-head"><h2><span class="dot"></span>출고그룹·센터 매핑</h2>
        <span>신규 출고처는 그룹과 센터 지정</span></div>
        <div class="table-scroll"><table class="rep-table logistics-channel-map lg187-channel-table">
          <thead><tr><th>출고 매출처</th><th>코드</th><th>출고그룹</th><th>센터명</th>
            <th>유니코어 대상</th><th>직접운송 대상</th></tr></thead>
          <tbody>${channels.map(ch=>{const saved=mapByChannel.get(String(ch.code))||
              mapByChannel.get(String(ch.name))||logisticsAllocationChannelMetaV185(ch,cfg);
            return`<tr data-lg187-channel data-code="${esc(ch.code)}" data-name="${esc(ch.name)}">
              <td class="name">${esc(ch.name)}</td><td>${esc(ch.code)}</td>
              <td><select data-lg187-group>${LOGISTICS_ALLOCATION_GROUPS_V185.filter(x=>x.code!=='ALL')
                .map(g=>`<option value="${g.code}" ${saved.groupCode===g.code?'selected':''}>${esc(g.name)}</option>`).join('')}</select></td>
              <td><input data-lg187-center value="${esc(saved.centerName||ch.name)}"></td>
              <td><input type="checkbox" data-lg187-unicore ${saved.unicore?'checked':''}></td>
              <td><input type="checkbox" data-lg187-direct ${saved.direct?'checked':''}></td></tr>`}).join('')}</tbody>
        </table></div></div>
    </div>`;

    bindTabs(main);
    const collect=()=>{
      main.querySelectorAll('[data-lg187-set-row]').forEach(tr=>{
        const x=set.costItems[+tr.dataset.lg187SetRow];
        x.name=tr.querySelector('[data-lg187-name]').value.trim();
        const provider=tr.querySelector('[data-lg187-provider]');
        const material=tr.querySelector('[data-lg187-material]');
        if(provider&&!provider.disabled){
          const s=suppliers.find(y=>y.code===provider.value);
          x.providerCode=s?.code||'';x.providerName=s?.name||'';
        }
        if(material&&!material.disabled)x.purchaseMaterialCode=material.value;
        x.scopeType=tr.querySelector('[data-lg187-scope]').value;
        x.scopeValue=tr.querySelector('[data-lg187-scopevalue]').value.trim();
        x.basis=tr.querySelector('[data-lg187-basis]').value;
        x.active=tr.querySelector('[data-lg187-active]').checked;
      });
      set.channelMappings=[...main.querySelectorAll('[data-lg187-channel]')].map(tr=>({
        channelCode:tr.dataset.code,channelName:tr.dataset.name,
        groupCode:tr.querySelector('[data-lg187-group]').value,
        centerName:tr.querySelector('[data-lg187-center]').value.trim()||tr.dataset.name,
        unicore:tr.querySelector('[data-lg187-unicore]').checked,
        direct:tr.querySelector('[data-lg187-direct]').checked
      }));
    };
    document.getElementById('lg187SetAdd').onclick=async()=>{
      collect();
      const code=document.getElementById('lg187SetCode').value.trim();
      const name=document.getElementById('lg187SetName').value.trim();
      if(!code||!name){toast('비용코드와 비용항목명을 입력해주세요.');return;}
      if(set.costItems.some(x=>x.code===code)){toast('이미 사용 중인 비용코드입니다.');return;}
      const supplier=suppliers.find(x=>x.code===document.getElementById('lg187SetSupplier').value);
      const materialCode=document.getElementById('lg187SetMaterialCode').value.trim();
      const materialName=document.getElementById('lg187SetMaterialName').value.trim()||name;
      if(materialCode&&!cfg.materials.some(x=>x.code===materialCode)){
        cfg.materials.push({code:materialCode,category:'물류비',name:materialName,unit:'월',
          purchasePackName:'',purchasePackQty:0,purchasePackUnit:'월',basePrice:0,
          openingQty:0,stockManaged:false,active:true});
      }
      set.costItems.push({
        code,name,providerCode:supplier?.code||'',providerName:supplier?.name||'',
        purchaseMaterialCode:materialCode,sourceMode:'PURCHASE_OR_MANUAL',
        scopeType:document.getElementById('lg187SetScope').value,
        scopeValue:document.getElementById('lg187SetScopeValue').value.trim(),
        basis:document.getElementById('lg187SetBasis').value,
        costType:document.getElementById('lg187SetCostType').value,
        active:true,accuracy:'자동배부'
      });
      cfg.logisticsAllocationSettings=set;cfg.purchaseSuppliers=cfg.materialSuppliers.map(x=>({...x}));
      await saveConfig(cfg);cache=null;toast('신규 비용항목을 추가했습니다.');render();
    };
    main.querySelectorAll('[data-lg187-set-del]').forEach(btn=>btn.onclick=()=>{
      collect();set.costItems.splice(+btn.dataset.lg187SetDel,1);render();
    });
    document.getElementById('lg187SettingsSave').onclick=async()=>{
      collect();set.updatedAt=new Date().toISOString();set.updatedBy=currentUser?.username||'';
      cfg.logisticsAllocationSettings=set;cfg.purchaseSuppliers=cfg.materialSuppliers.map(x=>({...x}));
      try{await saveConfig(cfg);cache=null;toast('물류비 기초설정을 저장했습니다.');render();}
      catch(e){toast('⚠️ '+(e.message||e));}
    };
  };

  window.BPONE_LOGISTICS_ALLOCATION_V187={
    version:V187,loadModel
  };
  // 외부 파일/캐시 지연 없이 새 물류비 화면을 즉시 다시 표시
  setTimeout(()=>{
    try{
      const logisticsViews=['물류비배분','품목별물류원가','물류비품목매핑','물류비배분설정'];
      if(typeof render==='function'&&typeof state!=='undefined'&&logisticsViews.includes(state.view)){
        render();
      }
    }catch(error){
      console.error('물류비 V187 초기 재렌더링 실패',error);
    }
  },0);

})();
