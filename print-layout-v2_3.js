/* Shared A4 SVG layout: browser print, PDF and PNG previews use the same geometry. */
(function(root){'use strict';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 const width=(s,size)=>Array.from(String(s)).reduce((n,c)=>n+(/[\u0020-\u007e]/.test(c)?(/[MW@]/.test(c)?0.85:0.56):1)*size,0);
 function lines(s,max,size){const out=[];let line='';for(const c of String(s??'')){if(c==='\n'){out.push(line);line='';continue;}if(line&&width(line+c,size)>max){out.push(line);line=c;}else line+=c;}out.push(line);return out;}
 const text=(s,x,y,size=3.2,anchor='start',bold=false,color='#111')=>`<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" font-weight="${bold?'700':'400'}" fill="${color}">${esc(s)}</text>`;
 const rect=(x,y,w,h,fill='none',stroke='#111')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="0.25"/>`;
 function cell(s,x,y,w,h,{size=2.8,bold=false,left=false,fill='white'}={}){const a=lines(s,w-2,size);if(a.length*size*1.25>h-1)throw Error('출력 칸 높이를 초과했습니다. 표시서식 조정이 필요합니다.');return rect(x,y,w,h,fill)+a.map((v,i)=>text(v,left?x+1:x+w/2,y+h/2+(i-(a.length-1)/2)*size*1.25+size*.34,size,left?'start':'middle',bold)).join('');}
 function svg(body,cls){return `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" width="190mm" height="277mm" viewBox="0 0 190 277" font-family="Malgun Gothic,Arial,sans-serif"><rect width="190" height="277" fill="white"/>${body}</svg>`;}
 function qrMatrix(payload){if(typeof root.qrcode!=='function')throw Error('QR 생성 모듈이 없습니다.');const q=root.qrcode(0,'M');q.addData(payload,'Byte');q.make();return Array.from({length:q.getModuleCount()},(_,r)=>Array.from({length:q.getModuleCount()},(_,c)=>q.isDark(r,c)));}
 function qr(payload,x,y,size){const m=qrMatrix(payload),n=m.length,unit=size/(n+8);let out=rect(x,y,size,size,'white','none');for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(m[r][c])out+=`<rect x="${x+(c+4)*unit}" y="${y+(r+4)*unit}" width="${unit}" height="${unit}" fill="#000" shape-rendering="crispEdges"/>`;return out;}
 function fit(s,w,h,max,min=3){for(let z=max;z>=min;z-=.5){const a=lines(s,w,z);if(a.length*z*1.2<=h)return {lines:a,size:z};}throw Error('긴 입력값이 A4 영역을 초과합니다. 내용을 생략하지 않았습니다.');}
 function block(s,x,y,w,h,max,min,bold=true){const f=fit(s,w,h,max,min);return f.lines.map((t,i)=>text(t,x,y+f.size+i*f.size*1.2,f.size,'start',bold)).join('');}
 function palletQuantity(item){const p=Number(item.labelPalletEa||item.palletEa),b=Number(item.labelBoxEa||item.boxEa);return p>0&&b>0&&Number.isInteger(p/b)?(p/b).toLocaleString('ko-KR')+'박스':p>0?p.toLocaleString('ko-KR')+' '+(item.productionUnit||'EA'):'';}
 function labelPage(row,companyName){const navy='#122A52';let s=rect(1,1,188,275,'white',navy);
 s+=block(companyName+' · PALLET LABEL',8,5,106,8,3,2)+text('완제품 · FINISHED GOODS',182,10,2.8,'end',false,navy);
 s+=text('완제품 식별표',95,27,8,'middle',true,navy)+`<path d="M8 33H182" stroke="${navy}" stroke-width=".5"/>`;
 s+=text('제품명',8,42,3.5)+block(row.item.name,8,45,174,31,12,4);
 s+=text('제조일자',8,86,3.5)+text(row.date,8,101,10,'start',true);
 s+=rect(8,112,174,29,'white',navy)+`<path d="M95 112V141" stroke="${navy}" stroke-width=".25"/>`;
 s+=text('규격',12,120,3.2)+text('적재수량',99,120,3.2)+block(row.item.weight||'',12,122,79,16,10,3)+block(palletQuantity(row.item),99,122,79,16,10,3);
 s+=text('생산 LOT · 표시 순번',8,152,3.5)+block(row.sequence,8,155,174,25,17,6);
 s+=block('생산라인: '+(row.line||''),8,181,174,9,3.1,2.5,false)+qr(row.payload,8,192,64);
 s+=text('품목·제조일 코드',80,196,4,'start',true)+block(row.payload,80,199,102,30,5,3.2,true);
 s+=text('PLT 순번',80,237,4)+block(row.sequence,108,229,68,17,9,3)+block(companyName,80,249,100,19,6,3);
 return svg(s,'label-sheet');}
 const COLS=[27,35,13,21,21,18,22,18,15],HEADS=['센터','제품명','수량','규격','제조일자','동결상태','차량번호','운전자 확인','예냉온도'];
 function displayedDate(r,e){return e?.manufactureConfirmed&&e.manufactureDate?e.manufactureDate:r.fifo?.date||'';}
 function rowValues(r,draft){const e=draft.rows[r.id];return [r.centerName,r.itemName,r.qty.toLocaleString('ko-KR')+(r.unit?' '+r.unit:''),r.spec,displayedDate(r,e),e.frozen?.value||'',e.plate||'',e.driver?.value||'',e.temperature?.value!==''&&e.temperature?.value!=null?e.temperature.value+' ℃':''];}
 function rowHeight(r,draft){const vals=draft?rowValues(r,draft):[r.centerName,r.itemName,'',r.spec,'','','','',''];return Math.max(8,...vals.map((v,i)=>lines(v,COLS[i]-2,2.7).length*3.4+2));}
 function checkHeights(checks){return checks.map(([a,b])=>Math.max(6,lines(a,46,2.65).length*3.3+2,lines(b,126,2.8).length*3.5+2));}
 function inspectionLayout(rows,checks,draft){const checkH=checkHeights(checks),firstStart=49+checkH.reduce((a,b)=>a+b,0)+11,pages=[];let at=0;
 while(at<rows.length){const first=pages.length===0,start=first?firstStart:17,cap=269-start,heights=rows.slice(at).map(r=>rowHeight(r,draft));if(heights[0]>cap-50)throw Error('긴 출고행이 한 장에 들어가지 않습니다. 표시서식을 조정해 주세요.');const total=heights.reduce((a,b)=>a+b,0);let count=0,used=0,last=total<=cap-50;
  if(last)count=heights.length;else{while(count<heights.length&&used+heights[count]<=cap){used+=heights[count++];}if(count===heights.length)count--;if(!count)count=1;}
  pages.push({rows:rows.slice(at,at+count),first,last,start,heights:heights.slice(0,count),checkH});at+=count;
 }return pages;}
 function tableHeader(y){let x=0;return HEADS.map((v,i)=>{const out=cell(v,x,y,COLS[i],8,{size:2.7,bold:true,fill:'#f2f4f7'});x+=COLS[i];return out;}).join('');}
 function footer(draft){const y=219,w=[47,22,38,38,20,12,13],d=draft.deviation;let s=cell('온도기록지 부착',0,y,47,12,{size:3,bold:true})+cell('이탈 발생 및 개선조치',47,y,143,6,{size:3,bold:true});let x=47;['발생시간','점검기준 이탈내역','개선조치 내역','조치완료시간','조치자','확인'].forEach((v,i)=>{s+=cell(v,x,y+6,w[i+1],6,{size:2.3,bold:true});x+=w[i+1];});
 s+=rect(0,y+12,47,31,'white');x=47;[d.time,d.detail,d.action,d.completed,'',''].forEach((v,i)=>{s+=cell(v,x,y+12,w[i+1],17,{size:2.55,left:i===1||i===2})+rect(x,y+29,w[i+1],7,'white')+rect(x,y+36,w[i+1],7,'white');x+=w[i+1];});s+=text('* 동결 경화상태 이상 시 제품중심온도 체크 후 기록',0,267,2.6);return s;}
 function inspectionPages(rows,draft,date,checks){const groups=inspectionLayout(rows,checks,draft);return groups.map((p,idx)=>{let s='';
  if(p.first){s+=text('차량 위생 및 출하검사 점검표',95,10,6.2,'middle',true)+text('작성안',0,20,2.8)+text('양호: O / 개선: X',25,20,2.8);['작성','검토','승인'].forEach((v,i)=>{s+=cell(v,139+i*17,16,17,6,{size:2.7,bold:true})+rect(139+i*17,22,17,10,'white');});s+=text('점검일 '+(draft.inspectionDate||''),0,40,3)+text('출고일 '+date,60,40,3)+text('작성자 '+(draft.author||''),120,40,3);
   s+=cell('관리 점검 항목',0,43,48,6,{size:3,bold:true,fill:'#f2f4f7'})+cell('관리 점검 사항',48,43,128,6,{size:3,bold:true,fill:'#f2f4f7'})+cell('점검',176,43,14,6,{size:3,bold:true,fill:'#f2f4f7'});let y=49;checks.forEach(([a,b],i)=>{s+=cell(a,0,y,48,p.checkH[i],{size:2.65,left:true})+cell(b,48,y,128,p.checkH[i],{size:2.8,left:true})+cell(draft.checks[i],176,y,14,p.checkH[i],{size:3.2,bold:true});y+=p.checkH[i];});
  }else s+=text('출하내역 계속',0,6,3.2,'start',true);
  s+=tableHeader(p.start-8);let y=p.start;p.rows.forEach((r,j)=>{let x=0;rowValues(r,draft).forEach((v,i)=>{s+=cell(v,x,y,COLS[i],p.heights[j],{size:2.7,left:i===1});x+=COLS[i];});y+=p.heights[j];});
  if(p.last)s+=footer(draft);s+=text((idx+1)+' / '+groups.length,190,275,2.6,'end');return svg(s,'inspection-sheet');});}
 function documentHtml(pages,title){return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>*{box-sizing:border-box}body{margin:0;background:#e8edf4}svg.label-sheet,svg.inspection-sheet{display:block;width:190mm;height:277mm;margin:8mm auto;background:white;break-after:page;overflow:visible}svg:last-child{break-after:auto}@page{size:A4 portrait;margin:10mm}@media print{body{background:white}svg.label-sheet,svg.inspection-sheet{margin:0;print-color-adjust:exact}}</style></head><body>${pages.join('')}</body></html>`;}
 root.BpPrintLayout={esc,lines,width,qrMatrix,labelPage,palletQuantity,rowValues,rowHeight,inspectionLayout,inspectionPages,documentHtml};
})(typeof window==='undefined'?globalThis:window);
