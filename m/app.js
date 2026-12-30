'use strict';
(function () {
  const URL_ = 'https://tewdeotayinwvucyuddu.supabase.co', KEY = 'sb_publishable_wKczBIpkagtSWGwHqlqQJg_9td1tPfm', STORE = 'sb-tewdeotayinwvucyuddu-auth-token';
  const CO = { ALL: '양사 공통', BLUEPINE: '블루파인', PINEFROZEN: '파인냉동' };
  const TABS = [['home', '홈'], ['notice', '공지'], ['doc', '결재'], ['week', '일정'], ['write', '작성']];
  const root = document.getElementById('app');
  const S = { tab: 'home', box: 'todo', data: null, doc: null, week: null, org: 'ALL', open: null, kind: '휴가', form: {}, msg: '', reject: false, reason: '', busy: false, files: [], compose: false, view: 'month', month: null, mon: [], pick: null, line: [''], ppl: {}, set: null, setCo: 'BLUEPINE' };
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
    if (tab === 'write') { S.form = {}; S.files = []; S.ppl = await rpc('appr_people') || {}; if (['회의', '공지'].includes(S.kind)) S.kind = '휴가'; prefill(S.data.me.companies[0]); }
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
      const b = d.body, rows = [['문서번호', d.id], ['신청자', d.dept + ' ' + d.who], ['올린 날', when(d.at)]].concat(d.kind === '휴가' ? [['종류', b.type], ['기간', b.from === b.to ? md(b.from) : md(b.from) + ' ~ ' + md(b.to)], ['사유', b.why]] : d.kind === '기안' ? [['내용', b.text]] : [['금액', won(b.amount)], ['사용일', md(b.day)], ['내용', b.title], ['거래처', b.payee || '-'], ['비고', b.note || '-']]);
      d.steps.forEach((s) => { if (s.reason) rows.push(['반려 사유', s.reason]); });
      return '<button class="link back" data-act="back">목록으로</button><div>' + head(d) + '<h2>' + h(d.title) + '</h2><strong class="navy">' + h(d.status) + '</strong></div><dl>' + rows.map(([k, v]) => '<div><dt>' + h(k) + '</dt><dd>' + h(v) + '</dd></div>').join('') + '</dl>' +
        (d.files.length ? '<div class="files"><h3>첨부</h3>' + d.files.map((f) => '<button data-act="file" data-v="' + h(f.id) + '">' + h(f.name) + ' (' + size(f.size) + ')</button>').join('') + '</div>' : '') +
        '<div><h3>결재 순서</h3><div class="steps">' + d.steps.map((s) => '<div><span class="sub">' + h(s.name) + '</span><br><strong class="navy">' + h(s.state === '대기' ? (s.now ? '결재할 차례' : '-') : s.state) + '</strong>' + (s.at ? '<br><span class="sub">' + when(s.at) + '</span>' : '') + '</div>').join('') + '</div></div>' +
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
      const kinds = [['휴가', '휴가'], ['지출결의', '지출'], ['기안', '기안']];
      const F = {
        '휴가': () => '<label class="f">종류<select data-f="type">' + ['연차', '오전 반차', '오후 반차', '병가', '경조', '기타'].map((t) => '<option' + (S.form.type === t ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' + field('from', '시작일', 'date') + field('to', '종료일', 'date') + field('why', '사유', 'text', 'maxlength="500"'),
        '지출결의': () => field('day', '사용일', 'date') + field('amount', '금액(원)', 'text', 'inputmode="numeric" maxlength="16"') + field('title', '내용', 'text', 'maxlength="100"') + field('payee', '거래처(선택)', 'text', 'maxlength="100"') + field('note', '비고(선택)', 'text', 'maxlength="1000"'),
        '기안': () => field('title', '제목', 'text', 'maxlength="100"') + '<label class="f">내용<textarea rows="9" maxlength="5000" data-f="text">' + h(S.form.text) + '</textarea></label>',
        '회의': () => field('title', '회의명', 'text', 'maxlength="100"') + field('day', '날짜', 'date') + field('at', '시간', 'time') + field('place', '장소(선택)', 'text', 'maxlength="100"'),
        '공지': () => field('title', '제목', 'text', 'maxlength="100"') + '<label class="f">내용<textarea rows="7" maxlength="5000" data-f="body">' + h(S.form.body) + '</textarea></label>'
      }[S.kind]();
      return '<h1>' + (S.kind === '회의' ? '일정 등록' : post ? '공지 작성' : '작성') + '</h1><div class="form">' + (post ? '' : seg('kind', kinds, S.kind)) + (orgs.length > 1 ? '<div><strong>' + (post ? '알릴 대상' : '소속 회사') + '</strong>' + seg('co', orgs.map((c) => [c, CO[c]]), S.form.co) + '</div>' : '') + F +
        (post ? '' : lineBox()) + (post ? '' : '<div><label class="f">첨부(선택, 5개까지)<input type="file" id="files" multiple accept="image/jpeg,image/png,.pdf,.xlsx,.xls,.docx,.hwp,.hwpx"></label>' + S.files.map((x, i) => '<div class="row"><span>' + h(x.name) + ' <span class="sub">' + size(x.size) + '</span></span><button type="button" data-act="drop" data-v="' + i + '">빼기</button></div>').join('') + '<p class="sub">사진 · PDF · 엑셀 · 워드 · 한글, 1개 10MB까지</p></div>') + '<button class="main" data-act="submit">' + (post ? '등록' : '결재 올리기') + '</button>' + (post ? '<button data-act="tab" data-v="' + S.tab + '">취소</button>' : '') + '</div>';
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
    const body = Object.assign({}, f); if (S.kind === '휴가') body.type = f.type || '연차'; else if (S.kind === '지출결의') body.amount = String(f.amount || '').replace(/[,\s원]/g, '');
    const r = await rpc('appr_submit', { p_company: f.co, p_kind: S.kind, p_body: body, p_files: files, p_approvers: line });
    S.form = {}; S.files = []; S.tab = 'doc'; S.box = 'mine'; await load(); S.doc = await rpc('appr_doc', { p_id: r.id }); S.msg = '결재를 올림';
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
    kind: (v) => { const co = S.form.co; S.kind = v; S.form = {}; S.msg = ''; if (!['회의', '공지'].includes(v)) { S.form.co = S.data.me.companies.includes(co) ? co : S.data.me.companies[0]; if (S.form.co !== co) prefill(S.form.co); } draw(); },
    co: (v) => { if (['회의', '공지'].includes(S.kind)) S.form.co = v; else prefill(v); draw(); },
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
  root.addEventListener('input', (e) => { const t = e.target; if (t.dataset.f) S.form[t.dataset.f] = t.value; if (t.id === 'reason') S.reason = t.value; });
  root.addEventListener('change', (e) => {
    if (e.target.dataset.line) { S.line[+e.target.dataset.line] = e.target.value; draw(); return; }
    if (e.target.id !== 'files') return;
    const L = [...e.target.files];
    run(async () => { if (S.files.length + L.length > 5) throw new Error('첨부는 5개까지 넣을 수 있습니다.'); for (const x of L) S.files.push(await pack(x)); });
  });
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('uid').value.trim(), pw = document.getElementById('pw').value;
    run(async () => { await login(id, pw); S.tab = 'home'; await load(); });
  });
  // 다른 기기에서 처리한 내용을 다시 불러옴. 작성 중일 때는 그대로 둠
  document.addEventListener('visibilitychange', () => { if (!document.hidden && session && S.data && !S.busy && !['write', 'set'].includes(S.tab) && !S.reject && !S.compose && !document.querySelector('.view')) run(async () => { await load(); if (S.doc) S.doc = await rpc('appr_doc', { p_id: S.doc.id }); }); });
  if (session) run(load); else draw();
})();
