'use strict';
(function () {
  const URL_ = 'https://tewdeotayinwvucyuddu.supabase.co', KEY = 'sb_publishable_wKczBIpkagtSWGwHqlqQJg_9td1tPfm', STORE = 'sb-tewdeotayinwvucyuddu-auth-token';
  const CO = { ALL: '양사 공통', BLUEPINE: '블루파인', PINEFROZEN: '파인냉동' };
  const TABS = [['home', '홈'], ['notice', '공지'], ['doc', '결재'], ['week', '일정'], ['write', '작성']];
  const root = document.getElementById('app');
  const S = { tab: 'home', box: 'todo', data: null, doc: null, week: null, org: 'ALL', open: null, kind: '근태', form: {}, msg: '', reject: false, reason: '', busy: false, files: [], imgs: {}, imgNo: 0, html: null, items: [{ n: '', q: '1', p: '' }], compose: false, view: 'month', month: null, mon: [], pick: null, line: [''], ppl: {}, set: null, setCo: 'BLUEPINE' };
  // BP관리시스템과 같은 로그인 정보를 함께 씀 (한쪽에서 로그인하면 다른 쪽도 로그인됨)
  let storeOk = true; // 저장이 막힌 휴대폰에서는 이번 접속만 유지
  function saved() { try { const v = JSON.parse(localStorage.getItem(STORE)); return v && v.access_token && v.refresh_token ? v : null; } catch (e) { return null; } }
  let session = saved();

  // 화면에 넣는 글자는 모두 여기를 거침
  const h = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = (iso) => new Date(iso + 'T00:00:00Z');
  const iso = (d) => d.toISOString().slice(0, 10);
  const plus = (s, n) => { const d = day(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const monday = (s) => plus(s, -((day(s).getUTCDay() + 6) % 7));
  const md = (s) => { const d = day(s); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '(' + '일월화수목금토'[d.getUTCDay()] + ')'; };
  const seoul = (t) => new Date(new Date(t).getTime() + 324e5).toISOString();
  const when = (t) => md(seoul(t).slice(0, 10)) + ' ' + seoul(t).slice(11, 16);
  const size = (n) => n < 1048576 ? Math.ceil(n / 1024) + 'KB' : (n / 1048576).toFixed(1) + 'MB';
  const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', hwp: 'application/x-hwp', hwpx: 'application/hwp+zip' };
  const won = (n) => Number(n).toLocaleString('ko-KR') + '원';
  // 목요일이 속한 달을 기준으로 주차 계산
  const weekName = (m) => { const t = day(plus(m, 3)); return (t.getUTCMonth() + 1) + '월 ' + Math.ceil(t.getUTCDate() / 7) + '주차'; };

  function keep(s) { session = s; try { s ? localStorage.setItem(STORE, JSON.stringify(s)) : localStorage.removeItem(STORE); } catch (e) { storeOk = false; } }
  async function auth(type, body) {
    const r = await fetch(URL_ + '/auth/v1/token?grant_type=' + type, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(r.status === 429 ? '잠시 뒤 다시 시도해 주세요.' : r.status < 500 ? '아이디 또는 비밀번호가 맞지 않습니다.' : '서버에 연결하지 못했습니다.'); e.status = r.status; throw e; }
    keep(Object.assign({}, j, { expires_at: j.expires_at || Math.floor(Date.now() / 1000) + j.expires_in }));
  }
  // BP관리시스템 로그인과 같은 순서로 아이디에 연결된 이메일을 찾음
  const MAILS = { kmv2: 'kmv2@naver.com' };
  async function login(id, pw) {
    const key = id.toLowerCase(); let L = [id], err;
    if (!id.includes('@')) {
      let old = null; try { old = localStorage.getItem('bpone_auth_email_' + key); } catch (e) { /* 저장이 막힌 휴대폰 */ }
      const safe = key.replace(/[^a-z0-9._-]/g, '');
      L = [...new Set([old, MAILS[key], safe && safe + '@users.bpone.app'].filter(Boolean))];
    }
    for (const email of L) { try { await auth('password', { email, password: pw }); return; } catch (e) { if (e.status !== 400) throw e; err = e; } }
    throw err || new Error('아이디를 확인해 주세요.');
  }
  let renewing = null;
  function renew() {
    if (!renewing) renewing = auth('refresh_token', { refresh_token: session.refresh_token }).catch((e) => { if (e.status && e.status < 500 && e.status !== 429) { keep(null); throw new Error('다시 로그인해 주세요.'); } throw e; }).finally(() => { renewing = null; });
    return renewing;
  }
  async function fresh() {
    // 다른 창에서 로그아웃하거나 로그인을 연장했으면 그 정보를 따름
    session = saved() || (storeOk ? null : session);
    if (!session) throw new Error('다시 로그인해 주세요.');
    if (session.expires_at * 1000 - Date.now() < 60000) await renew();
  }
  async function rpc(name, args, again) {
    await fresh();
    const r = await fetch(URL_ + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) });
    if (r.status === 401 && !again) { await renew(); return rpc(name, args, true); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.code === 'P0001' || j.code === '28000' ? j.message : '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
    return j;
  }

  async function run(fn) {
    if (S.busy) return;
    S.busy = true; S.msg = ''; root.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try { await fn(); } catch (e) { S.msg = e instanceof TypeError ? '인터넷 연결을 확인해 주세요.' : e.message; }
    S.busy = false; draw();
    if (S.msg) { const m = root.querySelector('.msg'); if (m) m.scrollIntoView({ block: 'nearest' }); }
  }
  async function load() {
    if (!S.week) S.week = monday(seoul(Date.now()).slice(0, 10));
    if (S.tab === 'week' && S.view === 'month') {
      if (!S.month) S.month = seoul(Date.now()).slice(0, 7);
      // 그 달에 걸친 주를 모두 불러와 합침
      const L = []; for (let w = monday(S.month + '-01'); w.slice(0, 7) <= S.month; w = plus(w, 7)) L.push(w);
      const R = await Promise.all(L.map((w) => rpc('appr_load', { p_monday: w })));
      S.data = R[0]; S.mon = [].concat(...R.map((r) => r.meetings)).filter((m) => m.day.slice(0, 7) === S.month);
      return;
    }
    S.data = await rpc('appr_load', { p_monday: S.week });
  }
  async function go(tab) {
    S.tab = tab; S.reject = false; S.reason = ''; S.compose = false;
    if (tab === 'home') S.week = null;
    if (tab === 'week') { S.month = null; S.week = null; S.pick = null; }
    if (tab === 'set') { S.set = await rpc('appr_settings'); return; }
    if (tab === 'write') { S.form = {}; S.files = []; S.imgs = {}; S.html = null; S.items = [{ n: '', q: '1', p: '' }]; S.ppl = await rpc('appr_people') || {}; if (['회의', '공지'].includes(S.kind)) S.kind = '근태'; prefill(S.data.me.companies[0]); }
    if (tab === 'doc') S.doc = null;
    await load();
    // PC에서는 첫 문서를 바로 보여 줌
    if (tab === 'doc' && matchMedia('(min-width:900px)').matches && S.data[S.box][0]) S.doc = await rpc('appr_doc', { p_id: S.data[S.box][0].id });
  }

  // 최근에 쓴 결재선을 미리 채움. 그 사이 빠진 사람은 제외
  function prefill(co) {
    const c = S.ppl[co] || { people: [], line: [] }, L = c.line.filter((id) => c.people.some((p) => p.id === id));
    S.form.co = co; S.line = L.length ? L : [''];
  }
  const lineBox = () => {
    const P = (S.ppl[S.form.co] || { people: [] }).people;
    return '<div class="line"><strong>결재선</strong>' + S.line.map((id, i) => '<div class="row"><span>' + (i + 1) + '차</span><select class="s" data-line="' + i + '" aria-label="' + (i + 1) + '차 결재자"><option value="">결재자 고르기</option>' + P.filter((p) => p.id === id || !S.line.includes(p.id)).map((p) => '<option value="' + h(p.id) + '"' + (p.id === id ? ' selected' : '') + '>' + h(p.name + ' ' + (p.position || '') + ' (' + (p.dept || '-') + ')') + '</option>').join('') + '</select>' + (S.line.length > 1 ? '<button type="button" data-act="lineDrop" data-v="' + i + '">빼기</button>' : '') + '</div>').join('') + (S.line.length < 4 ? '<button type="button" data-act="lineAdd">결재자 추가</button>' : '') + '<p class="sub">위에서부터 차례로 결재함</p></div>';
  };
  const seg = (name, items, cur, cls) => '<div class="seg ' + (cls || '') + '">' + items.map(([v, t]) => '<button type="button" data-act="' + name + '" data-v="' + h(v) + '" aria-pressed="' + (v === cur) + '">' + h(t) + '</button>').join('') + '</div>';
  const field = (id, label, type, extra) => '<label class="f">' + label + '<input type="' + type + '" data-f="' + id + '" value="' + h(S.form[id]) + '" ' + (extra || '') + '></label>';
  const head = (d) => '<span class="sub">' + h(d.kind) + ', ' + h(CO[d.company]) + '</span>';
  // ----- 문서 편집기
  // 저장 · 붙여넣기 · 보기 모두 이 함수를 거쳐 정해진 꾸밈만 남김
  const TAG = { P: 'p', DIV: 'p', BR: 'br', B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's', SPAN: 'span', FONT: 'span', H1: 'h3', H2: 'h3', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', UL: 'ul', OL: 'ol', LI: 'li', TABLE: 'table', TBODY: 'tbody', THEAD: 'tbody', TFOOT: 'tbody', TR: 'tr', TD: 'td', TH: 'th' };
  const DROP = ['STYLE', 'SCRIPT', 'HEAD', 'TITLE', 'META', 'LINK', 'XML', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'COLGROUP', 'COL', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'];
  const CLS = ['fs-1', 'fs-2', 'fs-3', 'fs-4', 'fs-5', 'al-c', 'al-r', 'c-n', 'c-r'], BLOCK = 'p,div,table,ul,ol,h1,h2,h3,h4,h5,h6';
  function clean(root, onImg) {
    const walk = (n) => {
      if (n.nodeType === 3) return h(n.nodeValue.replace(/[\n\r\t]+/g, ' ')).replace(/\u00a0/g, '&nbsp;').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      if (n.nodeType !== 1 || DROP.includes(n.nodeName.toUpperCase())) return '';
      if (n.nodeName === 'IMG') return onImg ? onImg(n) : '';
      let inner = [...n.childNodes].map(walk).join('');
      const t = TAG[n.nodeName]; if (!t) return inner;
      if (t === 'br') return '<br>';
      if (t === 'p' && n.querySelector(BLOCK)) return inner;
      const st = n.getAttribute('style') || '', c = new Set([...n.classList].filter((x) => CLS.includes(x)));
      const px = /font-size:\s*([\d.]+)(pt|px)/i.exec(st), size = { 1: 'fs-1', 2: 'fs-1', 3: 'fs-2', 4: 'fs-3', 5: 'fs-4', 6: 'fs-5', 7: 'fs-5' }[n.getAttribute('size')];
      if (n.nodeName === 'FONT' && size) c.add(size);
      if (px && t === 'span') { const v = px[1] * (px[2].toLowerCase() === 'pt' ? 4 / 3 : 1); if (v < 12) c.add('fs-1'); else if (v > 25) c.add('fs-5'); else if (v > 20.5) c.add('fs-4'); else if (v > 17) c.add('fs-3'); }
      const al = n.getAttribute('align') || (/text-align:\s*(center|right)/i.exec(st) || [])[1]; if (al && t !== 'table') { if (/center/i.test(al)) c.add('al-c'); if (/right/i.test(al)) c.add('al-r'); }
      const col = (n.getAttribute('color') || '').toLowerCase(); if (col === '#c00000') c.add('c-r'); if (col === '#000f5b') c.add('c-n');
      if (t !== 'b' && t !== 'h3' && t !== 'th' && t !== 'table' && t !== 'tr' && t !== 'tbody' && /font-weight:\s*(bold|[6-9]00)/i.test(st) && inner) inner = '<b>' + inner + '</b>';
      if (t === 'span' && /text-decoration[^;]*underline/i.test(st)) inner = '<u>' + inner + '</u>';
      if (t === 'span' && !c.size) return inner;
      let at = c.size ? ' class="' + [...c].join(' ') + '"' : '';
      if (t === 'td' || t === 'th') for (const k of ['colspan', 'rowspan']) { const v = parseInt(n.getAttribute(k), 10); if (v > 1 && v < 100) at += ' ' + k + '="' + v + '"'; }
      return '<' + t + at + '>' + (inner || (t === 'p' || t === 'td' || t === 'th' ? '<br>' : '')) + '</' + t + '>';
    };
    return [...root.childNodes].map(walk).join('').replace(/<!--|-->/g, '');
  }
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html').body;
  const wide = (n) => (['w-25', 'w-50', 'w-75', 'w-100'].find((c) => n.classList.contains(c)) || 'w-50');
  const imgEdit = (n) => S.imgs[n.dataset.img] ? '<img data-img="' + h(n.dataset.img) + '" class="' + wide(n) + '">' : '';
  const imgView = (n) => /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png)$/.test(n.dataset.path || '') ? '<img data-path="' + n.dataset.path + '" class="' + wide(n) + '" alt="본문 그림">' : imgEdit(n);
  const rich = (html) => html ? '<div class="rich">' + clean(parse(html), imgView) + '</div>' : '';
  const FORM = '<h3>1. 목적</h3><p><br></p><h3>2. 내용</h3><p><br></p><h3>3. 예산</h3><p><br></p><h3>4. 일정</h3><p><br></p><h3>5. 기대 효과</h3><p><br></p>';
  const editor = (label) => { const b = (v, t, title) => '<button type="button" data-ed="' + v + '"' + (title ? ' title="' + title + '" aria-label="' + title + '"' : '') + '>' + t + '</button>'; return '<div class="edw"><strong>' + label + '</strong><div class="bar2" role="toolbar" aria-label="편집 도구"><select data-eds="fontSize" aria-label="글씨 크기"><option value="">글씨 크기</option><option value="1">작게</option><option value="3">보통</option><option value="4">조금 크게</option><option value="5">크게</option><option value="6">아주 크게</option></select>' + b('bold', '<b>굵게</b>') + b('underline', '<u>밑줄</u>') + '<select data-eds="foreColor" aria-label="글자색"><option value="">글자색</option><option value="#14161f">검정</option><option value="#000F5B">남색</option><option value="#C00000">빨강</option></select>' + b('justifyLeft', '왼쪽') + b('justifyCenter', '가운데') + b('justifyRight', '오른쪽') + b('insertUnorderedList', '• 목록') + b('insertOrderedList', '1. 번호') + b('table', '표 넣기') + b('image', '그림') + b('undo', '되돌리기') + '</div><div class="bar2 tb" hidden>' + b('rowAdd', '줄 추가') + b('colAdd', '칸 추가') + b('rowDel', '줄 삭제') + b('colDel', '칸 삭제') + b('tblDel', '표 삭제') + '</div><div class="bar2 ib" hidden><span>그림 크기</span>' + b('w-25', '25%') + b('w-50', '50%') + b('w-75', '75%') + b('w-100', '100%') + b('imgDel', '그림 삭제') + '</div><div id="ed" class="rich" contenteditable="true" role="textbox" aria-multiline="true" aria-label="' + label + '"></div><p class="sub" id="edmsg">엑셀 · 워드 · 한글의 표와 글, 화면 캡처를 붙여 넣을 수 있음</p><input type="file" id="edimg" accept="image/jpeg,image/png" hidden></div>'; };
  const ed = () => document.getElementById('ed');
  let range = null, pic = null;
  function sync() { const e = ed(); if (!e) return; S.html = clean(e, imgEdit); live(); }
  function mount() {
    const e = ed(); range = null; pic = null; if (!e) return;
    if (S.html == null) S.html = S.kind === '기안' ? FORM : '';
    e.innerHTML = S.html; srcs(e);
    try { document.execCommand('styleWithCSS', false, false); document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (x) { /* 지원하지 않는 브라우저 */ }
  }
  const urls = {};
  // 본문 그림 불러오기: 작성 중이면 내 기기에서, 올린 문서면 서버에서
  function srcs(box) {
    box.querySelectorAll('img[data-img]').forEach((n) => { const x = S.imgs[n.dataset.img]; if (x) n.src = x.url; });
    box.querySelectorAll('img[data-path]').forEach(async (n) => { const p = n.dataset.path; try { if (!urls[p]) urls[p] = store('authenticated/appr-files/' + p, { method: 'GET' }).then((r) => r.blob()).then((b) => URL.createObjectURL(b)); n.src = await urls[p]; } catch (e) { delete urls[p]; n.alt = '그림을 불러오지 못함'; } });
    box.querySelectorAll('img').forEach((n) => { n.onload = () => fit(n.closest('.paper')); });
  }
  // A4 한 장(794 x 1123)에 맞춤: 간격 → 글씨(최소 10pt) → 그림 순으로 줄임
  function fit(p) {
    if (!p || !p.parentNode) return;
    const box = p.parentNode, c = p.cloneNode(true), m = document.createElement('div'); m.className = 'measure'; c.className = 'paper a4'; c.style.zoom = 1; m.append(c); document.body.append(m);
    let k = 0; for (; k < 4; k++) { c.className = 'paper a4 d' + k; if (c.offsetHeight <= 1124) break; } m.remove();
    const over = k === 4; if (over) k = 3;
    p.className = 'paper d' + k + (p.dataset.fluid ? '' : ' a4'); if (!p.dataset.fluid) p.style.zoom = Math.min(1, box.clientWidth / 794);
    const out = p.closest('#live,.vp'), w = out && out.querySelector('.over'); if (w) w.hidden = !over;
  }
  function live() { const v = document.getElementById('live'); if (!v || !v.clientWidth) return; v.querySelector('.hold').innerHTML = paper(draft()); srcs(v); fit(v.querySelector('.paper')); const n = document.getElementById('tot'); if (n) n.textContent = won(draft().body.amount); }
  function after() { mount(); live(); const p = root.querySelector('.right .paper'); if (p) { if (!matchMedia('(min-width:900px)').matches) p.dataset.fluid = '1'; srcs(p); fit(p); } }
  async function addImg(file) {
    if (Object.keys(S.imgs).length >= 10) throw new Error('본문 그림은 10개까지 넣을 수 있습니다.');
    const x = await pack(file), k = String(++S.imgNo); S.imgs[k] = Object.assign(x, { url: URL.createObjectURL(x.blob) });
    back(); document.execCommand('insertHTML', false, '<img data-img="' + k + '" class="w-50"><br>'); srcs(ed()); sync();
  }
  function back() { const e = ed(); e.focus(); if (range && e.contains(range.commonAncestorContainer)) { const g = getSelection(); g.removeAllRanges(); g.addRange(range); } else { const g = getSelection(); g.selectAllChildren(e); g.collapseToEnd(); } }
  const say = (t) => { const m = document.getElementById('edmsg'); if (m) m.textContent = t; };
  const cell = () => { const e = ed(), g = range && range.startContainer, c = g && (g.nodeType === 1 ? g : g.parentNode).closest('td,th'); return c && e && e.contains(c) ? c : null; };
  function tool(v) {
    const e = ed(); if (!e) return;
    if (/^w-/.test(v) || v === 'imgDel') { if (!pic) return; if (v === 'imgDel') { pic.remove(); pic = null; root.querySelector('.ib').hidden = true; } else pic.className = v; sync(); return; }
    const c = cell();
    if (v === 'image') { document.getElementById('edimg').click(); return; }
    if (v === 'table') { const a = prompt('표 크기를 적어 주세요 (줄 x 칸)', '3x3'), m = /^\s*(\d{1,2})\s*[xX*,× ]\s*(\d{1,2})\s*$/.exec(a || ''); if (!m) { if (a) say('표 크기는 3x4처럼 적어 주세요.'); return; } const R = Math.max(1, Math.min(30, +m[1])), K = Math.max(1, Math.min(10, +m[2])); back(); document.execCommand('insertHTML', false, '<table><tbody>' + Array.from({ length: R }, (_, i) => '<tr>' + (i ? '<td><br></td>' : '<th><br></th>').repeat(K) + '</tr>').join('') + '</tbody></table><p><br></p>'); sync(); return; }
    if (/^(row|col|tbl)/.test(v)) {
      if (!c) { say('표 안을 먼저 눌러 주세요.'); return; }
      const tr = c.parentNode, t = c.closest('table'), n = c.cellIndex, mk = (tag) => { const x = document.createElement(tag); x.innerHTML = '<br>'; return x; };
      if (v === 'rowAdd') { const r = document.createElement('tr'); [...tr.cells].forEach(() => r.append(mk('td'))); tr.after(r); }
      if (v === 'colAdd') [...t.rows].forEach((r) => { const x = r.cells[Math.min(n, r.cells.length - 1)]; if (x) x.after(mk(x.nodeName)); });
      if (v === 'rowDel') { tr.remove(); if (!t.rows.length) t.remove(); }
      if (v === 'colDel') { [...t.rows].forEach((r) => { if (r.cells[n]) r.cells[n].remove(); }); if (![...t.rows].some((r) => r.cells.length)) t.remove(); }
      if (v === 'tblDel') t.remove();
      sync(); return;
    }
    back(); document.execCommand(v); sync();
  }
  async function paste(e) {
    const d = e.clipboardData, html = d.getData('text/html'), imgs = [...d.files].filter((x) => /^image\//.test(x.type)); e.preventDefault(); range = getSelection().rangeCount ? getSelection().getRangeAt(0).cloneRange() : range;
    const body = html ? parse(html) : null, hasText = body && (body.textContent.trim() || body.querySelector('table'));
    try {
      if (imgs.length && !hasText) { for (const f of imgs) await addImg(new File([f], '그림.' + (f.type === 'image/png' ? 'png' : 'jpg'), { type: f.type })); return; }
      if (body) {
        let lost = 0; const jobs = [];
        body.querySelectorAll('img').forEach((n) => { const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=\s]+)$/.exec(n.getAttribute('src') || ''); if (m) jobs.push([n, m]); else { lost++; n.remove(); } });
        for (const [n, m] of jobs) { if (Object.keys(S.imgs).length >= 10) { lost++; n.remove(); continue; } const raw = Uint8Array.from(atob(m[2].replace(/\s/g, '')), (c) => c.charCodeAt(0)), x = await pack(new File([raw], '그림.' + (m[1] === 'png' ? 'png' : 'jpg'), { type: 'image/' + m[1] })), k = String(++S.imgNo); S.imgs[k] = Object.assign(x, { url: URL.createObjectURL(x.blob) }); n.dataset.img = k; }
        back(); document.execCommand('insertHTML', false, clean(body, imgEdit) + (body.querySelector('table') ? '<p><br></p>' : '')); srcs(ed()); sync(); say(lost ? '글과 함께 복사한 그림 ' + lost + '개는 옮겨지지 않음. 그림만 따로 복사해 붙이거나 「그림」 단추로 넣어 주세요.' : '붙여 넣음'); return;
      }
      back(); document.execCommand('insertText', false, d.getData('text/plain')); sync();
    } catch (x) { say(x.message); }
  }
  const full = (x) => { if (!x) return ''; const d = day(x); return d.getUTCFullYear() + '년 ' + (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일(' + '일월화수목금토'[d.getUTCDay()] + ')'; };
  const digits = (v) => String(v == null ? '' : v).replace(/[,\s원]/g, '');
  const NOTE = { '휴가 신청서': '위와 같이 휴가를 신청하오니 결재하여 주시기 바랍니다.', '조퇴 · 외출 신청서': '위와 같이 신청하오니 결재하여 주시기 바랍니다.', '연장 · 특근 신청서': '위와 같이 추가 근무를 신청하오니 결재하여 주시기 바랍니다.', '지출결의서': '위와 같이 지출하고자 하오니 결재하여 주시기 바랍니다.', '기안서': '위와 같이 기안하오니 결재하여 주시기 바랍니다.' };
  const formName = (d) => d.kind === '기안' ? '기안서' : d.kind === '지출결의' ? '지출결의서' : ['조퇴', '외출'].includes(d.body.type) ? '조퇴 · 외출 신청서' : ['연장', '특근'].includes(d.body.type) ? '연장 · 특근 신청서' : '휴가 신청서';
  // 회사 문서 서식. 작성 중 미리보기, 결재 확인, 인쇄에 같이 씀
  function paper(d) {
    const b = d.body, name = formName(d), row = (k, v) => '<tr><th>' + k + '</th><td>' + (h(v) || '&nbsp;') + '</td></tr>', sec = (k, v) => v ? '<section><h3>' + k + '</h3><p>' + h(v) + '</p></section>' : '';
    const sign = [{ name: d.who, state: d.id ? '신청' : '', at: d.id ? d.at : null }].concat(d.steps), date = d.id ? seoul(d.at).slice(0, 10) : seoul(Date.now()).slice(0, 10);
    let main = '';
    if (d.kind === '기안') main = '<table class="info">' + row('제목', b.title) + row('신청자', (d.dept ? d.dept + ' ' : '') + d.who) + '</table>' + rich(b.html);
    else if (d.kind === '지출결의') {
      const pre = b.stage === '사전 승인';
      main = '<table class="info">' + row('구분', b.stage) + row('제목', b.title) + row('신청자', (d.dept ? d.dept + ' ' : '') + d.who) + row(pre ? '사용 예정일' : '사용일', full(b.day)) + row('거래처', b.payee) + row('결제 방법', b.method) + '</table><p class="sum"><span>' + (pre ? '예상 금액' : '지출 금액') + '</span><strong>' + (b.amount ? won(b.amount) : '-') + '</strong></p><table class="items"><thead><tr><th>품목</th><th>수량</th><th>단가(원)</th><th>금액(원)</th></tr></thead><tbody>' + b.items.map((x) => '<tr><td>' + (h(x.n) || '&nbsp;') + '</td><td>' + (x.q ? Number(x.q).toLocaleString('ko-KR') : '') + '</td><td>' + (x.p ? Number(x.p).toLocaleString('ko-KR') : '') + '</td><td>' + (x.a ? Number(x.a).toLocaleString('ko-KR') : '') + '</td></tr>').join('') + '</tbody><tfoot><tr><th colspan="3">합계</th><td>' + (b.amount ? Number(b.amount).toLocaleString('ko-KR') : '-') + '</td></tr></tfoot></table>' + rich(b.html);
    } else main = '<table class="info">' + row('신청자', (d.dept ? d.dept + ' ' : '') + d.who) + row('종류', b.type) + row(b.from && b.to && b.from !== b.to ? '기간' : '날짜', b.from && b.to && b.from !== b.to ? full(b.from) + ' ~ ' + full(b.to) : full(b.from)) + (b.t1 ? row('시각', b.t2 ? b.t1 + ' ~ ' + (b.t2 < b.t1 ? '다음 날 ' : '') + b.t2 : b.t1 + '부터') : '') + row('사유', b.why) + row('업무 인수자', b.cover) + '</table>' + rich(b.html);
    return '<article class="paper"><div class="ptop"><div><p class="pco">' + h(CO[d.company]) + '</p><h2>' + name + '</h2><p class="sub">' + (d.id ? '문서번호 ' + d.id : '작성 중') + '</p></div><div class="sign">' + sign.map((x, i) => '<div><b>' + (i ? i + '차' : '신청') + '</b><span>' + (h(x.name) || '&nbsp;') + '</span><i>' + h(x.state === '대기' ? '' : x.state) + '</i><small>' + (x.at ? md(seoul(x.at).slice(0, 10)) : '&nbsp;') + '</small></div>').join('') + '</div></div>' + main +
      (d.files.length ? '<section><h3>첨부</h3><p>' + d.files.map((x, i) => (i + 1) + '. ' + h(x.name)).join('<br>') + '</p></section>' : '') + d.steps.filter((x) => x.reason).map((x) => sec('반려 사유', x.reason)).join('') + '<div class="pend"><p>' + NOTE[name] + '</p><p>' + full(date) + '</p><p>신청자 <strong>' + h(d.who) + '</strong></p></div></article>';
  }
  // 작성 중인 내용을 서버로 보낼 모양으로 정리
  function bodyOf() {
    const f = S.form;
    if (S.kind === '근태') return { type: f.type || '연차', from: f.from, to: f.to, t1: f.t1, t2: f.t2, why: f.why, cover: f.cover, html: S.html || '' };
    if (S.kind === '지출결의') return { stage: f.stage, title: f.title, day: f.day, payee: f.payee, method: f.method || '', html: S.html || '', items: S.items.map((x) => ({ n: x.n.trim(), q: digits(x.q), p: digits(x.p) })).filter((x) => x.n || x.p) };
    return { title: f.title, html: S.html == null ? FORM : S.html };
  }
  function draft() {
    const b = bodyOf(), P = (S.ppl[S.form.co] || { people: [] }).people;
    if (S.kind === '근태') { if (!['연차', '병가', '경조', '기타'].includes(b.type)) b.to = b.from; if (!['조퇴', '외출', '연장', '특근'].includes(b.type)) b.t1 = ''; if (b.type === '조퇴') b.t2 = ''; }
    if (b.items) { b.items = b.items.map((x) => Object.assign(x, { q: Number(x.q) || 0, p: Number(x.p) || 0, a: Math.round((Number(x.q) || 0) * (Number(x.p) || 0)) })); b.amount = b.items.reduce((n, x) => n + x.a, 0); if (!b.items.length) b.items = [{ n: '' }]; }
    return { kind: S.kind, company: S.form.co, who: S.data.me.name, body: b, files: S.files, steps: S.line.map((id) => ({ name: (P.find((p) => p.id === id) || {}).name, state: '' })) };
  }
  const show = (x) => S.org === 'ALL' || x.company === 'ALL' || x.company === S.org;
  const meetRow = (m) => '<div class="meet"><div class="row"><span><strong>' + h(m.at) + ' ' + h(m.title) + '</strong><br><span class="sub">' + h(CO[m.company]) + (m.place ? ', ' + h(m.place) : '') + '</span></span><button data-act="check" data-v="' + m.id + '" aria-pressed="' + m.checked + '" class="' + (m.checked ? 'on' : '') + '">' + (m.checked ? '확인함' : '확인') + '</button></div>' + (m.edit ? '<p class="sub">확인 ' + m.names.length + '명' + (m.names.length ? ': ' + h(m.names.join(', ')) : '') + '</p><button class="link" data-act="removeM" data-v="' + m.id + '">일정 내리기</button>' : '') + '</div>';
  const addBtn = (kind, label) => S.data.me.post.length ? '<button class="main" data-act="compose" data-v="' + kind + '">' + label + '</button>' : '';
  const orgSeg = () => S.data.me.companies.length > 1 ? seg('org', [['ALL', '전체'], ['BLUEPINE', '블루파인'], ['PINEFROZEN', '파인냉동']], S.org, 'org') : '';

  const V = {
    home() {
      const D = S.data;
      return '<h1>홈</h1><div class="cols"><button class="big" data-act="tab" data-v="doc"><span>결재할 문서<b>' + D.todo.length + '건</b></span><span>확인하기</span></button>' +
        '<section><h2>이번 주 회의</h2>' + (D.meetings.map((m) => '<div class="day"><h2>' + md(m.day) + '<br>' + h(m.at) + '</h2><div><span>' + h(m.title) + '<br><span class="sub">' + h(CO[m.company]) + (m.place ? ', ' + h(m.place) : '') + '</span></span></div></div>').join('') || '<p class="empty">등록된 회의가 없음</p>') + '</section>' +
        '<section><h2>최근 공지</h2>' + (D.notices.slice(0, 3).map((n) => '<button class="plain" data-act="notice" data-v="' + n.id + '">' + (n.read ? '' : '<strong class="navy">새 글 </strong>') + h(n.title) + '<br><span class="sub">' + h(CO[n.company]) + ', ' + when(n.at) + '</span></button>').join('') || '<p class="empty">등록된 공지가 없음</p>') + '</section></div>';
    },
    doc() {
      const L = S.data[S.box], d = S.doc;
      return '<h1>결재</h1><div class="two ' + (d ? 'open' : '') + '"><div class="left">' + seg('box', [['todo', '결재할 문서'], ['mine', '내가 올림'], ['done', '처리함']], S.box) +
        '<div class="list">' + (L.map((x) => '<button class="plain doc" data-act="open" data-v="' + x.id + '" aria-pressed="' + (!!d && d.id === x.id) + '"><span>' + head(x) + '<br><strong>' + h(x.title) + '</strong><br><span class="sub">' + h(x.dept) + ' ' + h(x.who) + ', ' + when(x.at) + '</span></span><strong class="navy">' + h(x.status) + '</strong></button>').join('') || '<p class="empty">문서가 없음</p>') + '</div></div>' +
        (d ? '<div class="right detail">' + V.detail(d) + '</div>' : '') + '</div>';
    },
    detail(d) {
      return '<button class="link back" data-act="back">목록으로</button><div class="row tools"><strong class="navy">' + h(d.status) + '</strong><button data-act="print">인쇄 · PDF 저장</button></div>' + paper(d) +
        (d.files.length ? '<div class="files"><h3>첨부 열기</h3>' + d.files.map((f) => '<button data-act="file" data-v="' + h(f.id) + '">' + h(f.name) + ' (' + size(f.size) + ')</button>').join('') + '</div>' : '') +
        (S.reject ? '<label class="f">반려 사유<textarea rows="3" maxlength="500" id="reason">' + h(S.reason) + '</textarea></label>' : '') +
        (d.canDecide ? '<div class="act"><button data-act="reject">' + (S.reject ? '취소' : '반려') + '</button><button class="main" data-act="' + (S.reject ? 'no' : 'yes') + '">' + (S.reject ? '반려하기' : '승인') + '</button></div>' : '') +
        (d.canCancel ? '<div class="act"><button data-act="cancel">올린 문서 취소</button></div>' : '');
    },
    week() {
      const M = S.data.meetings.filter(show);
      if (S.compose) return V.write();
      const top = '<div class="row"><h1>회의 일정</h1>' + addBtn('회의', '일정 등록') + '</div><div class="bar">' + seg('view', [['month', '월별'], ['week', '주별']], S.view, 'org');
      if (S.view === 'month') return top + V.month();
      return top + '<div class="row wk"><button data-act="move" data-v="-7">지난주</button><span><strong class="navy">' + weekName(S.week) + '</strong><br><span class="sub">' + md(S.week) + ' ~ ' + md(plus(S.week, 4)) + '</span></span><button data-act="move" data-v="7">다음 주</button></div>' + orgSeg() + '</div><div class="week">' +
        [0, 1, 2, 3, 4, 5, 6].map((i) => { const x = plus(S.week, i), L = M.filter((m) => m.day === x); if (i > 4 && !L.length) return '';
          return '<section class="day"><h2>' + md(x) + '</h2><div>' + (L.map(meetRow).join('') || '<span class="sub">회의 없음</span>') + '</div></section>'; }).join('') + '</div>';
    },
    month() {
      const M = S.mon.filter(show), a = S.month + '-01', last = new Date(Date.UTC(+S.month.slice(0, 4), +S.month.slice(5), 0)).getUTCDate(), today = seoul(Date.now()).slice(0, 10);
      const cells = '<i></i>'.repeat(day(a).getUTCDay()) + Array.from({ length: last }, (_, i) => {
        const x = plus(a, i), L = M.filter((m) => m.day === x);
        return '<button data-act="pick" data-v="' + x + '" aria-pressed="' + (S.pick === x) + '" aria-label="' + md(x) + ' 회의 ' + L.length + '건" class="' + (x === today ? 'today' : '') + '"><b>' + (i + 1) + '</b>' + (L.length ? '<span class="cnt">' + L.length + '건</span>' : '') + L.slice(0, 3).map((m) => '<span class="ttl">' + h(m.at) + ' ' + h(m.title) + '</span>').join('') + (L.length > 3 ? '<span class="ttl">외 ' + (L.length - 3) + '건</span>' : '') + '</button>';
      }).join('');
      const D = S.pick ? [S.pick] : [...new Set(M.map((m) => m.day))];
      return '<div class="row wk"><button data-act="mmove" data-v="-1">지난달</button><strong class="navy">' + S.month.slice(0, 4) + '년 ' + +S.month.slice(5) + '월</strong><button data-act="mmove" data-v="1">다음 달</button></div>' + orgSeg() + '</div>' +
        '<div class="cal"><div class="dow">' + [...'일월화수목금토'].map((c) => '<span>' + c + '</span>').join('') + '</div><div class="grid">' + cells + '</div></div><section><div class="row"><h2>' + (S.pick ? md(S.pick) + ' 회의' : '이달 회의 ' + M.length + '건') + '</h2>' + (S.pick ? '<button class="link" data-act="pick" data-v="' + S.pick + '">이달 전체 보기</button>' : '') + '</div>' +
        (D.map((x) => { const L = M.filter((m) => m.day === x); return '<div class="mday"><h3>' + md(x) + '</h3><div>' + (L.map(meetRow).join('') || '<span class="sub">회의 없음</span>') + '</div></div>'; }).join('') || '<p class="empty">등록된 회의가 없음</p>') + '</section>';
    },
    notice() {
      if (S.compose) return V.write();
      return '<div class="row"><h1>공지사항</h1>' + addBtn('공지', '공지 작성') + '</div>' + orgSeg() + '<div class="list">' + (S.data.notices.filter(show).map((n) => '<article><button class="plain doc" data-act="notice" data-v="' + n.id + '" aria-expanded="' + (S.open === n.id) + '"><span><strong>' + h(n.title) + '</strong><br><span class="sub">' + h(CO[n.company]) + ', ' + h(n.author) + ', ' + when(n.at) + '</span></span><strong class="navy">' + (n.read ? '읽음' : '새 글') + '</strong></button>' + (S.open === n.id ? '<p class="body">' + h(n.body) + '</p>' + (n.edit ? '<button class="link" data-act="removeN" data-v="' + n.id + '">공지 내리기</button>' : '') : '') + '</article>').join('') || '<p class="empty">등록된 공지가 없음</p>') + '</div>';
    },
    write() {
      const me = S.data.me, post = S.kind === '회의' || S.kind === '공지', orgs = post ? me.post : me.companies;
      if (!orgs.includes(S.form.co)) S.form.co = orgs[0];
      const kinds = [['근태', '근태'], ['지출결의', '지출'], ['기안', '기안']];
      const F = {
        '근태': () => {
          const t = S.form.type || '연차', days = ['연차', '병가', '경조', '기타'].includes(t);
          return '<label class="f">종류<select data-f="type" data-redraw="1">' + [['휴가', ['연차', '오전 반차', '오후 반차', '병가', '경조']], ['근무 중', ['조퇴', '외출']], ['추가 근무', ['연장', '특근']], ['그 밖', ['기타']]].map(([g, L]) => '<optgroup label="' + g + '">' + L.map((x) => '<option' + (t === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</optgroup>').join('') + '</select></label>' +
            field('from', days ? '시작일' : '날짜', 'date') + (days ? field('to', '종료일', 'date') : '') +
            (t === '조퇴' ? field('t1', '나가는 시각', 'time') : t === '외출' ? field('t1', '나가는 시각', 'time') + field('t2', '돌아오는 시각', 'time') : ['연장', '특근'].includes(t) ? field('t1', '시작 시각', 'time') + field('t2', '종료 시각', 'time') : '') + field('why', '사유', 'text', 'maxlength="500"') + field('cover', '업무 인수자(선택)', 'text', 'maxlength="50"') + editor('상세 내용(선택)');
        },
        '지출결의': () => {
          const pre = S.form.stage === '사전 승인';
          return '<div><strong>구분</strong>' + seg('stage', [['사전 승인', '사전 승인'], ['사후 정산', '사후 정산']], S.form.stage) + '<p class="sub">사기 전이면 사전 승인, 이미 썼으면 사후 정산</p></div>' + field('title', '제목', 'text', 'maxlength="100"') + field('day', pre ? '사용 예정일' : '사용일', 'date') +
            '<div class="its"><strong>품목</strong>' + S.items.map((x, n) => '<div class="it"><input data-it="n" data-n="' + n + '" value="' + h(x.n) + '" placeholder="품목" aria-label="품목 ' + (n + 1) + '" maxlength="100"><input data-it="q" data-n="' + n + '" value="' + h(x.q) + '" placeholder="수량" aria-label="수량 ' + (n + 1) + '" inputmode="decimal" maxlength="10"><input data-it="p" data-n="' + n + '" value="' + h(x.p) + '" placeholder="단가(원)" aria-label="단가 ' + (n + 1) + '" inputmode="numeric" maxlength="16">' + (S.items.length > 1 ? '<button type="button" data-act="itemDrop" data-v="' + n + '">빼기</button>' : '') + '</div>').join('') + (S.items.length < 20 ? '<button type="button" data-act="itemAdd">품목 추가</button>' : '') + '<p class="tot">합계 <strong id="tot">' + won(draft().body.amount) + '</strong></p></div>' +
            field('payee', '거래처(선택)', 'text', 'maxlength="100"') + '<label class="f">결제 방법(선택)<select data-f="method"><option value="">고르기</option>' + ['법인카드', '계좌이체', '현금', '개인카드'].map((x) => '<option' + (S.form.method === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></label>' + editor('상세 내용(선택)');
        },
        '기안': () => field('title', '제목', 'text', 'maxlength="100"') + editor('내용'),
        '회의': () => field('title', '회의명', 'text', 'maxlength="100"') + field('day', '날짜', 'date') + field('at', '시간', 'time') + field('place', '장소(선택)', 'text', 'maxlength="100"'),
        '공지': () => field('title', '제목', 'text', 'maxlength="100"') + '<label class="f">내용<textarea rows="7" maxlength="5000" data-f="body">' + h(S.form.body) + '</textarea></label>'
      }[S.kind]();
      return '<h1>' + (S.kind === '회의' ? '일정 등록' : post ? '공지 작성' : '작성') + '</h1><div class="' + (post ? '' : 'pair') + '"><div class="form">' + (post ? '' : seg('kind', kinds, S.kind)) + (orgs.length > 1 ? '<div><strong>' + (post ? '알릴 대상' : '소속 회사') + '</strong>' + seg('co', orgs.map((c) => [c, CO[c]]), S.form.co) + '</div>' : '') + F +
        (post ? '' : lineBox()) + (post ? '' : '<div><label class="f">첨부(선택, 5개까지)<input type="file" id="files" multiple accept="image/jpeg,image/png,.pdf,.xlsx,.xls,.docx,.hwp,.hwpx"></label>' + S.files.map((x, i) => '<div class="row"><span>' + h(x.name) + ' <span class="sub">' + size(x.size) + '</span></span><button type="button" data-act="drop" data-v="' + i + '">빼기</button></div>').join('') + '<p class="sub">사진 · PDF · 엑셀 · 워드 · 한글, 1개 10MB까지</p></div>') + '<button class="main" data-act="submit">' + (post ? '등록' : '결재 올리기') + '</button>' + (post ? '<button data-act="tab" data-v="' + S.tab + '">취소</button></div></div>' : '<button class="pv" data-act="preview">A4 모양 미리보기</button></div><aside id="live" aria-label="문서 미리보기"><p class="over msg" hidden>A4 한 장을 넘음. 내용을 줄이거나 그림을 작게 해 주세요.</p><div class="hold"></div></aside></div>');
    },
    set() {
      const T = S.set, A = T.approvers[S.setCo] || [], P = T.posters[S.setCo] || [], can = T.people.filter((p) => p.companies.includes(S.setCo));
      const nm = (p) => h(p.name + ' ' + (p.position || '') + ' (' + (p.dept || '-') + ')');
      return '<h1>설정</h1><div class="form">' + seg('setCo', [['BLUEPINE', '블루파인'], ['PINEFROZEN', '파인냉동']], S.setCo) + '<p class="sub">결재선은 문서를 쓸 때 고름. 여기서 정한 사람은 처음 쓸 때 미리 채워짐</p>' + [0, 1, 2].map((i) => '<label class="f">' + (i + 1) + '차 기본 결재자(선택)' + '<select class="ap"><option value="">없음</option>' + can.map((p) => '<option value="' + h(p.id) + '"' + (A[i] === p.id ? ' selected' : '') + '>' + nm(p) + '</option>').join('') + '</select></label>').join('') +
        '<div><strong>회의 · 공지 등록할 사람</strong>' + can.map((p) => '<label class="chk"><input type="checkbox" class="po" value="' + h(p.id) + '"' + (P.includes(p.id) ? ' checked' : '') + '>' + nm(p) + '</label>').join('') + '<p class="sub">양사 공통 글은 두 회사 모두에 지정된 사람만 올릴 수 있음</p></div><p>서버 파일 사용량: <strong>' + size(T.used) + '</strong> / 1GB</p><button class="main" data-act="saveSet">저장</button></div>';
    }
  };

  function draw() {
    if (!session) {
      S.data = null; S.doc = null; S.set = null; S.files = [];
      root.innerHTML = '<form class="login" id="login"><h1>결재 · 공지</h1><p class="sub">BP관리시스템 아이디로 로그인</p>' + (S.msg ? '<p class="msg" role="alert">' + h(S.msg) + '</p>' : '') + '<label class="f">아이디 또는 이메일<input id="uid" autocomplete="username" autocapitalize="none" required></label><label class="f">비밀번호<input id="pw" type="password" autocomplete="current-password" required></label><button class="main">로그인</button></form>';
      return;
    }
    if (!S.data) { root.innerHTML = '<div class="login"><p class="msg" role="alert">' + h(S.msg || '불러오지 못했습니다.') + '</p><button class="main" data-act="tab" data-v="home">다시 시도</button><button data-act="logout">로그아웃</button></div>'; return; }
    const n = S.data.todo.length;
    root.innerHTML = '<div class="shell"><header><strong>결재 · 공지</strong><nav aria-label="주 메뉴">' + TABS.map(([v, t]) => '<button data-act="tab" data-v="' + v + '"' + (S.tab === v ? ' aria-current="page"' : '') + '>' + t + (v === 'doc' && n ? ' ' + n : '') + '</button>').join('') + '</nav><span class="who">' + (S.data.me.admin ? '<button class="link" data-act="tab" data-v="set">설정</button>' : '') + '<a class="bp" href="/">BP관리시스템</a><button class="link" data-act="logout">로그아웃</button></span></header>' +
      '<p class="test">시험판. ' + h(S.data.me.name) + '님으로 접속 중</p><main>' + (S.msg ? '<p class="msg" role="status">' + h(S.msg) + '</p>' : '') + V[S.tab]() + '</main></div>';
    after();
  }

  // 휴대폰 사진은 긴 쪽 1600px로 줄여서 올림
  async function pack(f) {
    let blob = f, name = f.name, ext = (name.split('.').pop() || '').toLowerCase();
    if (!MIME[ext]) throw new Error('넣을 수 없는 파일입니다: ' + name);
    if (MIME[ext].startsWith('image/')) {
      const u = URL.createObjectURL(f), im = new Image();
      try {
        await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(new Error('사진을 읽지 못했습니다: ' + f.name)); im.src = u; });
        const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85)); name = name.replace(/\.[^.]+$/, '') + '.jpg'; ext = 'jpg';
      } finally { URL.revokeObjectURL(u); }
    }
    if (blob.size > 10485760) throw new Error('첨부는 1개 10MB까지 넣을 수 있습니다: ' + f.name);
    return { name, blob, mime: MIME[ext], size: blob.size, ext };
  }
  async function store(path, opt) {
    await fresh();
    const r = await fetch(URL_ + '/storage/v1/object/' + path, Object.assign({}, opt, { headers: Object.assign({ apikey: KEY, Authorization: 'Bearer ' + session.access_token }, opt.headers) }));
    if (!r.ok) throw new Error(opt.method === 'POST' ? '첨부를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' : '첨부를 열지 못했습니다.');
    return r;
  }
  async function submit() {
    const f = S.form;
    if (S.kind === '회의' || S.kind === '공지') {
      await rpc('appr_post', { p_kind: S.kind, p_company: f.co, p_body: f });
      const k = S.kind, d = f.day; S.form = {}; S.compose = false; S.org = 'ALL'; S.tab = k === '회의' ? 'week' : 'notice'; if (k === '회의') { S.week = monday(d); S.month = d.slice(0, 7); S.pick = null; }
      await load(); S.msg = k + ' 등록됨'; return;
    }
    const line = S.line.filter(Boolean); if (!line.length) throw new Error('결재자를 골라 주세요.');
    const files = [];
    for (const x of S.files) {
      // 실패 뒤 다시 눌러도 이미 올린 파일은 또 올리지 않음
      if (!x.path) { const p = S.data.me.uid + '/' + crypto.randomUUID() + '.' + x.ext; await store('appr-files/' + p, { method: 'POST', headers: { 'Content-Type': x.mime }, body: x.blob }); x.path = p; }
      files.push({ name: x.name, path: x.path });
    }
    const body = bodyOf(), used = parse(S.html || '').querySelectorAll('img[data-img]'), done = {};
    for (const n of used) {
      const k = n.dataset.img, x = S.imgs[k]; if (!x || done[k]) continue;
      if (!x.path) { const p = S.data.me.uid + '/' + crypto.randomUUID() + '.' + x.ext; await store('appr-files/' + p, { method: 'POST', headers: { 'Content-Type': x.mime }, body: x.blob }); x.path = p; }
      done[k] = 1; files.push({ name: '본문 그림 ' + k + '.' + x.ext, path: x.path, inline: true });
    }
    body.html = (S.html || '').replace(/<img data-img="(\d+)"/g, (m, k) => '<img data-path="' + S.imgs[k].path + '"');
    const r = await rpc('appr_submit', { p_company: f.co, p_kind: S.kind, p_body: body, p_files: files, p_approvers: line });
    S.form = {}; S.files = []; S.imgs = {}; S.html = null; S.items = [{ n: '', q: '1', p: '' }]; S.tab = 'doc'; S.box = 'mine'; await load(); S.doc = await rpc('appr_doc', { p_id: r.id }); S.msg = '결재를 올림';
  }
  async function decide(ok) {
    const id = S.doc.id;
    if (!ok && !S.reason.trim()) throw new Error('반려 사유를 적어 주세요.');
    S.doc = await rpc('appr_decide', { p_id: id, p_ok: ok, p_reason: ok ? null : S.reason });
    S.reject = false; S.reason = ''; await load(); S.msg = S.doc.title + ' ' + (ok ? '승인함' : '반려함');
  }
  async function openFile(id) {
    const f = await rpc('appr_file', { p_id: id }), r = await store('authenticated/appr-files/' + f.path, { method: 'GET' }), u = URL.createObjectURL(await r.blob());
    if (!/^image\/(jpeg|png)$/.test(f.mime)) { const a = document.createElement('a'); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); return; }
    const v = document.createElement('div'), b = document.createElement('button'), im = document.createElement('img');
    v.className = 'view'; b.textContent = '닫기'; im.src = u; im.alt = f.name; b.onclick = () => { v.remove(); URL.revokeObjectURL(u); }; v.append(b, im); document.body.append(v); b.focus();
  }

  const A = {
    tab: (v) => run(() => go(v)),
    box: (v) => run(async () => { S.box = v; await go('doc'); }),
    open: (v) => run(async () => { S.reject = false; S.reason = ''; S.doc = await rpc('appr_doc', { p_id: +v }); }),
    back: () => { S.doc = null; S.msg = ''; S.reject = false; draw(); },
    reject: () => { S.reject = !S.reject; S.reason = ''; S.msg = ''; draw(); const r = document.getElementById('reason'); if (r) r.focus(); },
    yes: () => run(() => decide(true)), no: () => run(() => decide(false)),
    cancel: () => { if (confirm('이 문서를 취소할지?')) run(async () => { S.doc = await rpc('appr_cancel', { p_id: S.doc.id }); await load(); S.msg = '문서를 취소함'; }); },
    file: (v) => run(() => openFile(v)),
    move: (v) => run(async () => { S.week = plus(S.week, +v); await load(); }),
    org: (v) => { S.org = v; draw(); },
    check: (v) => run(async () => { const m = (S.view === 'month' ? S.mon : S.data.meetings).find((x) => x.id === +v); await rpc('appr_mark', { p_kind: '회의', p_id: m.id, p_on: !m.checked }); await load(); }),
    notice: (v) => run(async () => { const n = S.data.notices.find((x) => x.id === +v), was = S.tab === 'notice' && S.open === n.id; if (S.tab !== 'notice') S.org = 'ALL'; S.tab = 'notice'; S.open = was ? null : n.id; if (!n.read) { await rpc('appr_mark', { p_kind: '공지', p_id: n.id }); n.read = true; } }),
    removeM: (v) => { if (confirm('이 일정을 내릴지?')) run(async () => { await rpc('appr_remove', { p_kind: '회의', p_id: +v }); await load(); S.msg = '일정을 내림'; }); },
    removeN: (v) => { if (confirm('이 공지를 내릴지?')) run(async () => { await rpc('appr_remove', { p_kind: '공지', p_id: +v }); await load(); S.msg = '공지를 내림'; }); },
    kind: (v) => { const co = S.form.co; S.kind = v; S.form = {}; S.imgs = {}; S.html = null; S.msg = ''; if (!['회의', '공지'].includes(v)) { S.form.co = S.data.me.companies.includes(co) ? co : S.data.me.companies[0]; if (S.form.co !== co) prefill(S.form.co); } draw(); },
    co: (v) => { if (['회의', '공지'].includes(S.kind)) S.form.co = v; else prefill(v); draw(); },
    stage: (v) => { S.form.stage = v; S.msg = ''; draw(); },
    itemAdd: () => { S.items.push({ n: '', q: '1', p: '' }); draw(); },
    itemDrop: (v) => { S.items.splice(+v, 1); draw(); },
    print: () => window.print(),
    preview: () => { const v = document.createElement('div'), b = document.createElement('button'), p = document.createElement('div'); v.className = 'view'; b.textContent = '닫기'; b.onclick = () => v.remove(); p.className = 'vp'; p.innerHTML = '<p class="over msg" hidden>A4 한 장을 넘음. 내용을 줄이거나 그림을 작게 해 주세요.</p>' + paper(draft()); v.append(b, p); document.body.append(v); srcs(p); fit(p.querySelector('.paper')); b.focus(); },
    compose: (v) => { S.compose = true; S.kind = v; S.form = {}; S.msg = ''; draw(); },
    view: (v) => run(async () => { S.view = v; S.pick = null; await load(); }),
    pick: (v) => { S.pick = S.pick === v ? null : v; S.msg = ''; draw(); },
    mmove: (v) => run(async () => { const d = day(S.month + '-01'); d.setUTCMonth(d.getUTCMonth() + +v); S.month = iso(d).slice(0, 7); S.pick = null; await load(); }),
    lineAdd: () => { S.line.push(''); draw(); },
    lineDrop: (v) => { S.line.splice(+v, 1); draw(); },
    submit: () => run(submit),
    drop: (v) => { S.files.splice(+v, 1); draw(); },
    setCo: (v) => { S.setCo = v; S.msg = ''; draw(); },
    saveSet: () => { const a = [...root.querySelectorAll('.ap')].map((x) => x.value).filter(Boolean), p = [...root.querySelectorAll('.po:checked')].map((x) => x.value); run(async () => { S.set = await rpc('appr_settings', { p_company: S.setCo, p_approvers: a, p_posters: p }); S.msg = CO[S.setCo] + ' 설정을 저장함'; }); },
    logout: () => { const t = session && session.access_token; keep(null); S.tab = 'home'; S.msg = ''; S.form = {}; S.week = null; draw(); if (t) fetch(URL_ + '/auth/v1/logout?scope=local', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t } }).catch(() => {}); }
  };
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !S.busy) A[b.dataset.act](b.dataset.v, b); });
  root.addEventListener('input', (e) => { const t = e.target; if (t.dataset.f) S.form[t.dataset.f] = t.value; if (t.dataset.it) S.items[+t.dataset.n][t.dataset.it] = t.value; if (t.id === 'ed') sync(); else if (t.dataset.f || t.dataset.it) { live(); const n = document.getElementById('tot'); if (n) n.textContent = won(draft().body.amount); } if (t.id === 'reason') S.reason = t.value; });
  root.addEventListener('change', (e) => {
    if (e.target.dataset.line) { S.line[+e.target.dataset.line] = e.target.value; draw(); return; }
    if (e.target.dataset.eds) { const v = e.target.value; if (v) { back(); document.execCommand(e.target.dataset.eds, false, v); sync(); } e.target.value = ''; return; }
    if (e.target.id === 'edimg') { const L = [...e.target.files]; e.target.value = ''; (async () => { try { for (const x of L) await addImg(x); } catch (x) { say(x.message); } })(); return; }
    if (e.target.dataset.redraw) { S.form[e.target.dataset.f] = e.target.value; draw(); return; }
    if (e.target.id !== 'files') return;
    const L = [...e.target.files];
    run(async () => { if (S.files.length + L.length > 5) throw new Error('첨부는 5개까지 넣을 수 있습니다.'); for (const x of L) S.files.push(await pack(x)); });
  });
  root.addEventListener('mousedown', (e) => { if (e.target.closest('[data-ed]')) e.preventDefault(); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ed]'); if (b) { tool(b.dataset.ed); return; }
    if (e.target.closest('#ed')) { ed().querySelectorAll('img.sel').forEach((n) => n.classList.remove('sel')); pic = e.target.nodeName === 'IMG' ? e.target : null; if (pic) pic.classList.add('sel'); root.querySelector('.ib').hidden = !pic; }
  });
  root.addEventListener('paste', (e) => { if (e.target.closest && e.target.closest('#ed')) paste(e); });
  root.addEventListener('drop', (e) => { if (!e.target.closest || !e.target.closest('#ed')) return; e.preventDefault(); const L = [...e.dataTransfer.files].filter((f) => /^image\/(jpeg|png)$/.test(f.type)); (async () => { try { for (const f of L) await addImg(f); } catch (x) { say(x.message); } })(); });
  document.addEventListener('selectionchange', () => { const e = ed(), g = getSelection(); if (e && g.rangeCount && e.contains(g.anchorNode)) { range = g.getRangeAt(0).cloneRange(); const t = root.querySelector('.tb'); if (t) t.hidden = !cell(); } });
  addEventListener('resize', () => { if (session && S.data) { live(); const p = root.querySelector('.right .paper'); if (p) fit(p); } });
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('uid').value.trim(), pw = document.getElementById('pw').value;
    run(async () => { await login(id, pw); S.tab = 'home'; await load(); });
  });
  // 다른 기기에서 처리한 내용을 다시 불러옴. 작성 중일 때는 그대로 둠
  document.addEventListener('visibilitychange', () => { if (!document.hidden && session && S.data && !S.busy && !['write', 'set'].includes(S.tab) && !S.reject && !S.compose && !document.querySelector('.view')) run(async () => { await load(); if (S.doc) S.doc = await rpc('appr_doc', { p_id: S.doc.id }); }); });
  if (session) run(load); else draw();
})();
