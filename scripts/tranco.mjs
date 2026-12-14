// 업체 대표 주소의 Tranco 순위(전 세계 사이트 접속 규모, 상위 100만)를 주간 기록에 적어 넣는다.
// Tranco는 날마다 목록을 새로 내고 지난 날짜의 목록도 남겨 둔다. 주마다 월요일 전날의 목록을 쓴다.
// 쓰는 법: node scripts/tranco.mjs            (가장 최근 주만)
//          node scripts/tranco.mjs --all      (순위가 비어 있는 모든 주)
import { readFile, writeFile, readdir } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const vendors = JSON.parse(await readFile(new URL('data/vendors.json', root), 'utf8'));
const want = new Map(vendors.map((v) => [v.domain, v.id]));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const dayBefore = (iso) => new Date(Date.parse(iso) - 86400000).toISOString().slice(0, 10);

async function ranksOn(date) {
  const info = await (await fetch(`https://tranco-list.eu/api/lists/date/${date}`, { signal: AbortSignal.timeout(30000) })).json();
  if (!info.available || !info.download) throw new Error(date + ' 목록 없음');
  const res = await fetch(info.download, { signal: AbortSignal.timeout(180000) });
  if (!res.ok) throw new Error('응답 ' + res.status);
  const found = new Map();
  let rest = '', lines = 0;
  const dec = new TextDecoder();
  for await (const chunk of res.body) {
    const parts = (rest + dec.decode(chunk, { stream: true })).split('\n');
    rest = parts.pop();
    for (const line of parts) {
      lines++;
      const c = line.indexOf(',');
      const id = want.get(line.slice(c + 1).trim());
      if (id) found.set(id, Number(line.slice(0, c)));
    }
  }
  if (lines < 500000) throw new Error('목록이 덜 받아짐: ' + lines);
  return { list: info.list_id, found };
}

const files = (await readdir(new URL('data/weeks/', root))).filter((f) => f.endsWith('.json')).sort();
const todo = process.argv.includes('--all') ? files : files.slice(-1);
let failed = 0;
for (const f of todo) {
  const url = new URL('data/weeks/' + f, root);
  const w = JSON.parse(await readFile(url, 'utf8'));
  if (w.siteList) continue;
  let got = null;
  for (let i = 0; i < 3 && !got; i++) {
    try { got = await ranksOn(dayBefore(w.week)); } catch (e) { console.error(w.week, e.message); await pause(5000 * (i + 1)); }
  }
  if (!got) { failed++; continue; }   // 못 받은 주는 그대로 둔다. 점수는 검색 자료만으로 계산된다.
  w.siteList = got.list;
  for (const e of w.entries) e.site = got.found.get(e.id) ?? null;
  await writeFile(url, JSON.stringify(w, null, 1) + '\n');
  console.log(w.week, got.list, w.entries.filter((e) => e.site).length + '곳');
  await pause(1500);
}
if (failed) console.error('못 받은 주:', failed);
