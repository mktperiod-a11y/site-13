// 업체 이름의 구글 검색 관심도(한국, 최근 3개월)를 받아 이번 주 기록(data/weeks/<월요일>.json)을 만든다.
// 구글 트렌드는 한 번에 5개까지만 견줄 수 있어서, 기준 업체 하나를 묶음마다 넣고 그 값으로 눈금을 맞춘다.
// 검색어는 업체 이름뿐이다.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { mondayOf } from './week.mjs';

const root = new URL('..', import.meta.url);
const vendors = JSON.parse(await readFile(new URL('data/vendors.json', root), 'utf8'));
const AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const cookies = new Map();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask(url) {
  const res = await fetch(url, {
    headers: { 'user-agent': AGENT, 'accept-language': 'ko-KR,ko', cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') },
    signal: AbortSignal.timeout(25000),
  });
  for (const line of res.headers.getSetCookie()) {
    const pair = line.split(';')[0];
    cookies.set(pair.slice(0, pair.indexOf('=')).trim(), pair.slice(pair.indexOf('=') + 1));
  }
  if (!res.ok) throw new Error('응답 ' + res.status);
  const text = await res.text();
  return JSON.parse(text.slice(text.indexOf('{')));
}

// 이름 여러 개의 날짜별 값(0~100)을 돌려준다.
async function series(names) {
  const req = { comparisonItem: names.map((keyword) => ({ keyword, geo: 'KR', time: 'today 3-m' })), category: 0, property: '' };
  const q = (o) => encodeURIComponent(JSON.stringify(o));
  const explore = await ask(`https://trends.google.com/trends/api/explore?hl=ko&tz=-540&req=${q(req)}`);
  const widget = explore.widgets.find((w) => w.id === 'TIMESERIES');
  const data = await ask(`https://trends.google.com/trends/api/widgetdata/multiline?hl=ko&tz=-540&req=${q(widget.request)}&token=${widget.token}`);
  const points = data.default.timelineData.filter((p) => !p.isPartial);
  return names.map((_, i) => points.map((p) => p.value[i]));
}

async function attempt(names) {
  for (let i = 0; i < 3; i++) {
    try { return await series(names); } catch (e) { console.error(names.join(','), e.message); await pause(6000 * (i + 1)); }
  }
  return null;
}

const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const week = mondayOf();
const files = (await readdir(new URL('data/weeks/', root))).filter((f) => f.endsWith('.json') && f < week + '.json').sort();
const last = files.length ? JSON.parse(await readFile(new URL('data/weeks/' + files.at(-1), root), 'utf8')) : null;
const anchorId = last?.anchor && vendors.some((v) => v.id === last.anchor) ? last.anchor : vendors[0].id;
const anchor = vendors.find((v) => v.id === anchorId);
const others = vendors.filter((v) => v.id !== anchorId);

await fetch('https://trends.google.com/trends/?geo=KR', { headers: { 'user-agent': AGENT } })
  .then((r) => { for (const line of r.headers.getSetCookie()) { const p = line.split(';')[0]; cookies.set(p.slice(0, p.indexOf('=')).trim(), p.slice(p.indexOf('=') + 1)); } })
  .catch(() => {});

const found = new Map();
const failed = [];
let anchorDone = false;
for (let i = 0; i < others.length; i += 4) {
  const pack = others.slice(i, i + 4);
  const got = await attempt([anchor.name, ...pack.map((v) => v.name)]);
  if (!got || mean(got[0]) === 0) { failed.push(...pack.map((v) => v.id)); continue; }
  const unit = 100 / mean(got[0]);            // 기준 업체의 석 달 평균을 100으로
  const put = (id, days) => found.set(id, {
    recent: Math.round(mean(days.slice(-28)) * unit * 10) / 10,
    before: Math.round(mean(days.slice(-56, -28)) * unit * 10) / 10,
    hits: days.slice(-56).reduce((s, x) => s + x, 0),
    weekly: Array.from({ length: 12 }, (_, k) => {            // 오래된 주부터 12주
      const end = days.length - (11 - k) * 7;
      return Math.round(mean(days.slice(Math.max(0, end - 7), end)) * unit * 10) / 10;
    }),
  });
  if (!anchorDone) { put(anchorId, got[0]); anchorDone = true; }
  pack.forEach((v, k) => put(v.id, got[k + 1]));
  await pause(3000);
}

// 받지 못한 업체는 지난 주 값을 그대로 두고 표시한다.
const entries = vendors.map((v) => {
  if (found.has(v.id)) return { id: v.id, name: v.name, ...found.get(v.id) };
  const old = last?.entries.find((e) => e.id === v.id);
  return old ? { ...old, name: v.name, stale: true } : { id: v.id, name: v.name, recent: null, before: null, hits: 0 };
});
if (!found.size) { console.error('구글 트렌드에서 아무것도 받지 못했습니다. 기록을 만들지 않습니다.'); process.exit(1); }
await writeFile(new URL(`data/weeks/${week}.json`, root),
  JSON.stringify({ week, collectedAt: new Date().toISOString(), anchor: anchorId, failed, entries }, null, 1) + '\n');
for (const e of entries) console.log(e.name, e.recent, e.before, e.hits, e.stale ? '(지난 값)' : '');
console.log('저장:', week, '받음', found.size, '못 받음', failed.length);
