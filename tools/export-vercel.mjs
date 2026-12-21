// Vercel 배포본의 소스 파일을 그대로 내려받아 저장소에 풀어 놓습니다.
// 사용: VERCEL_TOKEN, VERCEL_TEAM_ID, DEPLOYMENT_ID 환경변수
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const token = process.env.VERCEL_TOKEN, team = process.env.VERCEL_TEAM_ID;
let id = process.env.DEPLOYMENT_ID;
if (!token || !team || !id) throw new Error('VERCEL_TOKEN / VERCEL_TEAM_ID / DEPLOYMENT_ID 필요');
const api = (p) => `https://api.vercel.com${p}${p.includes('?') ? '&' : '?'}teamId=${team}`;
const headers = { Authorization: `Bearer ${token}` };

if (id && !id.startsWith('dpl_')) { // 주소(예: bluepine-eight.vercel.app)로 지정하면 배포 ID로 변환
  const r = await fetch(api(`/v13/deployments/${encodeURIComponent(id)}`), { headers });
  if (!r.ok) throw new Error(`배포 조회 실패 ${r.status} ${await r.text()}`);
  const d = await r.json(); console.log(`주소 ${id} → 배포 ${d.id} (${d.url})`); id = d.id;
}
const treeRes = await fetch(api(`/v6/deployments/${id}/files`), { headers });
if (!treeRes.ok) throw new Error(`파일 목록 실패 ${treeRes.status} ${await treeRes.text()}`);
const tree = await treeRes.json();

const files = [];
(function walk(nodes, prefix) {
  for (const n of nodes) {
    const p = prefix ? `${prefix}/${n.name}` : n.name;
    if (n.type === 'directory') walk(n.children || [], p);
    else if (n.type === 'file') files.push({ path: p, uid: n.uid });
  }
})(tree, '');

let ok = 0, bad = [];
for (const f of files) {
  if (!f.path.startsWith('src/')) continue;            // out/ 등 빌드 산출물 제외
  const rel = f.path.slice(4);
  const r = await fetch(api(`/v8/deployments/${id}/files/${f.uid}`), { headers });
  if (!r.ok) { bad.push(`${rel}: HTTP ${r.status}`); continue; }
  let buf = Buffer.from(await r.arrayBuffer());
  if ((r.headers.get('content-type') || '').includes('application/json')) {
    try { const j = JSON.parse(buf.toString('utf8')); if (j && typeof j.data === 'string') buf = Buffer.from(j.data, 'base64'); } catch {}
  }
  const sha = createHash('sha1').update(buf).digest('hex');
  if (sha !== f.uid) { bad.push(`${rel}: sha1 불일치 ${sha} != ${f.uid}`); continue; }
  await mkdir(path.dirname(rel) || '.', { recursive: true });
  await writeFile(rel, buf);
  ok++;
}
console.log(`내보내기 완료: ${ok}개 파일, 문제 ${bad.length}건`);
if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
