/* Read-only hypothetical FIFO. Never writes stock, shipments or confirmed lots. */
(function(root){
 'use strict';
 const JULY='2026-07-01';
 const valid=d=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(d||'')||Number(d.slice(0,4))<1900)return false;const t=new Date(d+'T00:00:00Z');return Number.isFinite(t.getTime())&&t.toISOString().slice(0,10)===d;};
 const amount=v=>{if(!['string','number'].includes(typeof v)||v==='')return NaN;return Number(v);};
 function baselineDate(v){v=String(v||'');if(v&&(!valid(v)||v>=JULY))throw Error('기초물량 기준일은 2026-06-30 이전의 유효한 날짜여야 합니다.');return v;}
 function calculate(cache,target,options={}){
  if(!valid(target)||target<JULY)throw Error('FIFO 조회일을 확인해 주세요.');
  const openingDate=baselineDate(options.openingDate),cfg=cache.config,items=cfg.items||[],states=new Map(),allocations=new Map(),warnings=new Set();
  const key=x=>{const code=x.itemCode||x.code,name=x.name||x.itemName||x.product;const matches=items.filter(i=>code?i.code===code:i.name===name);return matches.length===1?String(matches[0].code):String(code||name||'');};
  const state=k=>{if(!states.has(k))states.set(k,{lots:[],debt:0,risks:new Set()});return states.get(k);};
  const risk=(k,msg)=>{if(k)state(k).risks.add(msg);else for(const i of items)state(String(i.code)).risks.add(msg);warnings.add(msg);};
  const add=(k,qty,date,kind,reason='')=>{if(!k||!Number.isFinite(qty)||qty<0){risk(k,'입고수량 불명');return;}const s=state(k),paid=Math.min(s.debt,qty);s.debt-=paid;qty-=paid;if(qty>0)s.lots.push({qty,date,kind,reason});};
  const reset=(values,date,reason,full=false)=>{const entries=full?items.map(i=>[i.name,values[i.name]??values[i.code]??0]):Object.entries(values);for(const [name,value] of entries){const k=key({name})||name,q=amount(value);const s=state(k);s.lots=[];s.debt=0;if(!Number.isFinite(q)){risk(k,'실사수량 불명');continue;}s.debt=Math.max(0,-q);if(q>0)s.lots.push({qty:q,date:'',kind:'adjustment',reason});s.risks.add(reason);warnings.add(reason);}};
  for(const i of items){const v=cfg.openingStock?.[i.name]??cfg.openingStock?.[i.code];const s=state(String(i.code));if(v===undefined){s.risks.add('기초수량 미등록');continue;}const q=amount(v);if(Number.isFinite(q)&&q>=0)add(String(i.code),q,'','opening','기초재고 일자불명');else{s.debt=Number.isFinite(q)?Math.max(0,-q):0;s.risks.add('기초수량 불명');}}
  const monthly={};
  for(const rec of [...(cache.finishedGoodsStockRecords||[])].filter(r=>!r.canceled&&/^\d{4}-\d{2}$/.test(r.month||'')).sort((a,b)=>String(a.updatedAt||'').localeCompare(String(b.updatedAt||'')))){
   const [y,m]=rec.month.split('-').map(Number),d=new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);if(d>target)continue;
   const values=monthly[d]||(monthly[d]={}),snap=new Set();
   const put=(row,v)=>{const k=key(row);if(k&&v!==''&&v!=null&&Number.isFinite(amount(v))){values[k]=amount(v);return k;}return '';};
   if(rec.status==='closed')for(const row of rec.snapshot?.items||[]){const k=put(row,row.finalClosingQty??row.closingQty);if(k)snap.add(k);}
   for(const row of rec.adjustments||[])if(row.hasPhysicalQty!==false&&!snap.has(key(row)))put(row,row.physicalQty);
  }
  const returnsByDate={};
  if(options.returnsKnown!==true)risk('','반품이력 조회 미확인');
  for(const r of options.returns||[]){if(r.canceled===true)continue;const d=r.returnDate;if(!valid(d)){risk(key(r),'반품일자 불명');continue;}if(d<=target)(returnsByDate[d]||(returnsByDate[d]=[])).push(r);}
  const dates=[...new Set([...(cache.dates||[]),...Object.keys(cache.byDate||{}),...Object.keys(monthly),...Object.keys(returnsByDate),JULY])].filter(d=>valid(d)&&d<=target).sort();
  let openingBaselineApplied=false;
  for(const date of dates){
   // July is an output cutoff, not a reset of known receipt dates or FIFO order.
   // Only unidentified opening stock may receive the user's estimated baseline date.
   if(!openingBaselineApplied&&date>=JULY){
    if(openingDate)for(const s of states.values())s.lots=s.lots.map(l=>l.kind==='opening'&&!l.date?{...l,date:openingDate,kind:'user-opening',reason:'사용자 지정 기초기준일'}:l);
    openingBaselineApplied=true;
   }
   const rec=cache.byDate?.[date]||{};
   if(rec.checkpoint&&rec.checkpointBasis!=='END_OF_DAY')reset(rec.checkpoint,date,'실사 재고 로트불명',true);
   for(const r of returnsByDate[date]||[])risk(key(r),'반품 재입고·로트 미확정');
   for(const row of rec.prod||rec.production||[]){const q=amount(row.qty);if(q===0)continue;const k=key(row);if(rec.prodConfirm?.status!=='confirmed'){risk(k,'미확정 생산 제외');continue;}add(k,q,date,'production','확정 생산수량의 생산일 기준');}
   if((rec.outsourceEntries||[]).length){for(const row of rec.outsourceEntries)add(key(row),amount(row.qty),date,'purchase','매입일 기준·실제 제조일 불명');}
   else for(const [name,qty] of Object.entries(rec.outsource||{}))add(key({name}),amount(qty),date,'purchase','매입일 기준·실제 제조일 불명');
   const ships=[];
   for(const row of rec.outItems||[]){const k=key(row);const channels=row.channels?Object.entries(row.channels):Object.entries(row).filter(([name,v])=>!['name','itemCode','code','prices','unit','spec'].includes(name)&&['number','string'].includes(typeof v));
    for(const [channel,value] of channels){const q=amount(value);if(!Number.isFinite(q)){risk(k,'출고수량 불명');continue;}if(q<0){risk(k,'음수출고·반품 불명');continue;}if(q===0)continue;const found=(cfg.channelDefs||[]).filter(c=>c.name===channel);const code=row.channels?channel:found.length===1?found[0].code:'LEGACY:'+channel;if(!row.channels&&found.length!==1)risk(k,'출고 거래처 코드 불명');ships.push({k,code:String(code),qty:q});}
   }
   // Receipts precede shipments within a day; channel code order is an explicit assumption.
   ships.sort((a,b)=>a.code.localeCompare(b.code)||a.k.localeCompare(b.k));
   for(const ship of ships){const s=state(ship.k),segments=[];let left=ship.qty;while(left>0.0000001&&s.lots.length){const l=s.lots[0],q=Math.min(left,l.qty);segments.push({...l,qty:q,risks:[...s.risks],sameDay:l.date===date});l.qty-=q;left-=q;if(l.qty<0.0000001)s.lots.shift();}if(left>0.0000001){segments.push({qty:left,date:'',kind:'shortage',reason:'입고이력 부족·미확정',risks:[...s.risks],sameDay:false});s.debt+=left;warnings.add('입고이력 부족분 존재');}
    if(date===target){const id=JSON.stringify([date,ship.code,ship.k]);allocations.set(id,[...(allocations.get(id)||[]),...segments]);}
   }
   if(rec.checkpoint&&rec.checkpointBasis==='END_OF_DAY')reset(rec.checkpoint,date,'실사 재고 로트불명',true);
   if(monthly[date]){const mapped={};for(const [k,v]of Object.entries(monthly[date]))mapped[items.find(i=>String(i.code)===k)?.name||k]=v;reset(mapped,date,'월마감·조정 재고 로트불명');}
  }
  return {allocations,warnings:[...warnings],assumption:'FIFO 추정: 당일 생산·매입 후 출고, 센터코드 오름차순 가정. 실제 출고로트 및 당일 순서 미확인.'};
 }
 function splitRows(rows,result){return rows.flatMap(r=>{const parts=result.allocations.get(r.id)||[{qty:r.qty,date:'',kind:'shortage',reason:'전체 출고이력 연결 불명',risks:[]}];const total=parts.reduce((s,p)=>s+p.qty,0);if(Math.abs(total-r.qty)>0.000001)throw Error('FIFO 분할수량과 출고수량이 다릅니다.');return parts.map((p,i)=>({...r,baseId:r.id,id:r.id+'|FIFO|'+i+'|'+(['opening','user-opening'].includes(p.kind)?'opening':p.kind+'|'+p.date)+'|'+p.qty,qty:p.qty,fifo:p}));});}
 function label(p){if(!p)return '';const kind={'production':'생산일·FIFO 추정','purchase':'매입일·FIFO 추정 (제조일 아님)','user-opening':'사용자 지정·추정','opening':'기초일자 미확정','adjustment':'실사·조정 일자 미확정','shortage':'입고부족·미확정'}[p.kind]||'미확정';return kind+(p.sameDay?' · 당일가정':'')+(p.risks?.length?' · 이력 미확정':'');}
 root.BpShipmentFifo={calculate,splitRows,label,baselineDate};
})(typeof window==='undefined'?globalThis:window);
