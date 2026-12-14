// 지난 주 기록을 구글 트렌드의 지난 자료로 채운다. 한 번만 돌리는 도구다.
// 270일보다 짧은 기간은 날짜별 값이 나오므로, 기간을 둘로 나눠 받아 주마다 그 전날까지의 84일을 잘라 쓴다.
// 쓰는 법: node scripts/backfill.mjs 2025-12-29 2026-12-07   (첫 월요일, 끝 월요일)
import { readFile, writeFile, access } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const vendors = JSON.parse(await readFile(new URL('data/vendors.json', root), 'utf8'));
const AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const cookies = new Map();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const keep = (res) => { for (const line of res.headers.getSetCookie()) { const p = line.split(';')[0]; cookies.set(p.slice(0, p.indexOf('=')).trim(), p.slice(p.indexOf('=') + 1)); } };

async function ask(url) {
  const res = await fetch(url, { headers: { 'user-agent': AGENT, 'accept-language': 'ko-KR,ko', cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') }, signal: AbortSignal.timeout(25000) });
  keep(res);
  if (!res.ok) throw new Error('응답 ' + res.status);
  const text = await res.text();
  return JSON.parse(text.slice(text.indexOf('{')));
}

// 이름 여러 개의 날짜별 값을 { 날짜: [값...] } 으로 돌려준다.
async function series(names, time) {
  const q = (o) => encodeURIComponent(JSON.stringify(o));
  const req = { comparisonItem: names.map((keyword) => ({ keyword, geo: 'KR', time })), category: 0, property: '' };
  const explore = await ask(`https://trends.google.com/trends/api/explore?hl=ko&tz=-540&req=${q(req)}`);
  const widget = explore.widgets.find((w) => w.id === 'TIMESERIES');
  const data = await ask(`https://trends.google.com/trends/api/widgetdata/multiline?hl=ko&tz=-540&req=${q(widget.request)}&token=${widget.token}`);
  const out = new Map();
  for (const p of data.default.timelineData) out.set(iso(Number(p.time) * 1000), p.value);
  return out;
}
async function attempt(names, time) {
  for (let i = 0; i < 4; i++) {
    try { return await series(names, time); } catch (e) { console.error(time, names.join(','), e.message); await pause(30000 * (i + 1)); }
  }
  return null;
}

const [first, lastWeek] = process.argv.slice(2);
const from = Date.parse(first), to = Date.parse(lastWeek);
const anchor = vendors[0];
const others = vendors.filter((v) => v.id !== anchor.id);
const packs = []; for (let i = 0; i < others.length; i += 4) packs.push(others.slice(i, i + 4));

// 기간을 260일 안쪽 조각으로 나눈다. 조각마다 앞 84일이 겹친다.
const spans = [];
for (let s = from - 84 * DAY; s < to; ) { const e = Math.min(s + 259 * DAY, to - DAY); spans.push([s, e]); if (e >= to - DAY) break; s = e - 83 * DAY - 6 * DAY; }

await fetch('https://trends.google.com/trends/?geo=KR', { headers: { 'user-agent': AGENT } }).then(keep).catch(() => {});
const got = [];   // got[조각][묶음] = Map(날짜 → 값들)
for (const [s, e] of spans) {
  const row = [];
  for (const pack of packs) {
    const m = await attempt([anchor.name, ...pack.map((v) => v.name)], `${iso(s)} ${iso(e)}`);
    if (!m) { console.error('받지 못해 멈춥니다.'); process.exit(1); }
    console.log(iso(s), iso(e), pack.map((v) => v.name).join(','), m.size + '일');
    row.push(m); await pause(12000);
  }
  got.push(row);
}

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const r1 = (x) => Math.round(x * 10) / 10;
let made = 0;
for (let mon = from; mon <= to; mon += 7 * DAY) {
  const week = iso(mon);
  const file = new URL(`data/weeks/${week}.json`, root);
  if (await access(file).then(() => true, () => false)) { console.log(week, '이미 있음'); continue; }
  const days = Array.from({ length: 84 }, (_, i) => iso(mon - (84 - i) * DAY));
  const si = spans.findIndex(([s, e]) => s <= mon - 84 * DAY && e >= mon - DAY);
  if (si < 0) { console.error(week, '맞는 조각 없음'); process.exit(1); }
  const entries = [];
  packs.forEach((pack, pi) => {
    const m = got[si][pi];
    const cols = [anchor, ...pack].map((_, k) => days.map((d) => (m.get(d) ?? [])[k] ?? 0));
    const unit = 100 / mean(cols[0]);                       // 기준 업체의 84일 평균을 100으로
    const peak = 100 / Math.max(1, ...cols.flat());         // 주간 수집과 같은 눈금(가장 큰 날이 100)으로 맞춘 검색량
    const put = (v, c) => entries.push({ id: v.id, name: v.name,
      recent: r1(mean(c.slice(-28)) * unit), before: r1(mean(c.slice(-56, -28)) * unit),
      hits: Math.round(c.slice(-56).reduce((x, y) => x + y, 0) * peak),
      weekly: Array.from({ length: 12 }, (_, k) => r1(mean(c.slice(k * 7, k * 7 + 7)) * unit)) });
    if (pi === 0) put(anchor, cols[0]);
    pack.forEach((v, k) => put(v, cols[k + 1]));
  });
  entries.sort((a, b) => vendors.findIndex((v) => v.id === a.id) - vendors.findIndex((v) => v.id === b.id));
  await writeFile(file, JSON.stringify({ week, collectedAt: new Date().toISOString(), backfilled: true, anchor: anchor.id, failed: [], entries }, null, 1) + '\n');
  made++;
}
console.log('만든 주:', made);
