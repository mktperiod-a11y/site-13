// 네이버 데이터랩 검색어트렌드에서 업체 이름의 검색 추이를 받아 가장 최근 주 기록에 적어 넣는다.
// 한 번에 5개까지 견줄 수 있어서, 기준 업체 하나를 묶음마다 넣고 그 값으로 눈금을 맞춘다.
// 받지 못해도 멈추지 않는다. 그 주는 다른 자료만으로 점수를 낸다.
// --dry 를 붙이면 받은 값만 보여 주고 기록은 고치지 않는다.
import { readFile, writeFile, readdir } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const vendors = JSON.parse(await readFile(new URL('data/vendors.json', root), 'utf8'));
const dry = process.argv.includes('--dry');
const AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const PAGE = 'https://datalab.naver.com/keyword/trendSearch.naver';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 86400000;
const ymd = (t) => new Date(t).toISOString().slice(0, 10).replaceAll('-', '');
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const unescape = (s) => s.replaceAll('&quot;', '"').replaceAll('&#34;', '"').replaceAll('&amp;', '&');

async function series(names, start, end) {
  const body = new URLSearchParams({
    queryGroups: names.map((n) => `${n}__SZLIG__${n}`).join('__OUML__'),
    startDate: start, endDate: end, timeUnit: 'date', gender: '', age: '', device: '',
  });
  const head = { 'user-agent': AGENT, referer: PAGE, 'accept-language': 'ko-KR,ko' };
  const a = await fetch('https://datalab.naver.com/qcHash.naver', {
    method: 'POST', body, signal: AbortSignal.timeout(25000),
    headers: { ...head, 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'x-requested-with': 'XMLHttpRequest' },
  });
  const at = await a.text();
  if (!a.ok) throw new Error(`1단계 응답 ${a.status}: ${at.slice(0, 200)}`);
  const key = JSON.parse(at).hashKey;
  if (!key) throw new Error('1단계에 열쇠 없음: ' + at.slice(0, 200));
  const b = await fetch(`https://datalab.naver.com/keyword/trendResult.naver?hashKey=${key}`, { headers: head, signal: AbortSignal.timeout(25000) });
  const html = await b.text();
  if (!b.ok) throw new Error(`2단계 응답 ${b.status}: ${html.slice(0, 200)}`);
  const m = html.match(/id="graph_data"[^>]*>([\s\S]*?)<\/div>/);
  if (!m) throw new Error('2단계에 그래프 자료 없음: ' + html.replace(/\s+/g, ' ').slice(0, 400));
  const text = unescape(m[1].trim());
  if (process.env.NAVER_DEBUG) console.log('받은 모양:', text.slice(0, 500));
  const groups = JSON.parse(text);
  return names.map((n) => {
    const g = groups.find((x) => x.title === n) ?? groups[names.indexOf(n)];
    const byDay = new Map((g?.data ?? []).map((d) => [String(d.period).replaceAll('-', ''), Number(d.value)]));
    const out = [];
    for (let t = Date.parse(start.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')); ymd(t) <= end; t += DAY) out.push(byDay.get(ymd(t)) ?? 0);
    return out;
  });
}

const all = process.argv.includes('--all');   // 기록이 있는 모든 주를 한 번에 채운다
const files = (await readdir(new URL('data/weeks/', root))).filter((f) => f.endsWith('.json')).sort();
const targets = [];
for (const f of all ? files : files.slice(-1)) {
  const url = new URL('data/weeks/' + f, root);
  targets.push({ url, w: JSON.parse(await readFile(url, 'utf8')) });
}
const first = Date.parse(targets[0].w.week), lastMon = Date.parse(targets.at(-1).w.week);
const start = ymd(first - 84 * DAY), end = ymd(lastMon - DAY);
const startMs = first - 84 * DAY;
const anchor = vendors[0];
const others = vendors.filter((v) => v.id !== anchor.id);
const days = new Map();        // 업체 → 날짜별 값(묶음 안 눈금)
const anchorOf = new Map();    // 업체 → 같은 묶음에서 받은 기준 업체의 날짜별 값

for (let i = 0; i < others.length; i += 4) {
  const pack = others.slice(i, i + 4);
  let got = null;
  for (let k = 0; k < 3 && !got; k++) {
    try { got = await series([anchor.name, ...pack.map((v) => v.name)], start, end); }
    catch (e) { console.error('네이버:', pack.map((v) => v.name).join(','), e.message); await pause(6000 * (k + 1)); }
  }
  if (!got || mean(got[0]) === 0) continue;
  if (!days.has(anchor.id)) { days.set(anchor.id, got[0]); anchorOf.set(anchor.id, got[0]); }
  pack.forEach((v, k) => { days.set(v.id, got[k + 1]); anchorOf.set(v.id, got[0]); });
  await pause(3000);
}
console.log(`네이버 ${start}~${end}: 받음 ${days.size} / ${vendors.length}`);
if (days.size !== vendors.length) { console.log('전부 받지 못해 기록을 고치지 않습니다.'); process.exit(0); }   // 일부만 있으면 업체끼리 견줄 수 없다

const r1 = (x) => Math.round(x * 10) / 10;
for (const { url, w } of targets) {
  const to = Math.round((Date.parse(w.week) - startMs) / DAY);   // 이 주 월요일 전날까지
  const cut = (a) => a.slice(to - 84, to);
  for (const e of w.entries) {
    const unit = 100 / (mean(cut(anchorOf.get(e.id))) || 1);     // 기준 업체의 84일 평균을 100으로
    const d = cut(days.get(e.id));
    e.naver = { recent: r1(mean(d.slice(-28)) * unit), before: r1(mean(d.slice(-56, -28)) * unit) };
  }
  if (!all || w === targets.at(-1).w) console.log(w.week, w.entries.map((e) => `${e.name} ${e.naver.recent}`).join(', '));
  if (!dry) await writeFile(url, JSON.stringify(w, null, 1) + '\n');
}
console.log(dry ? '시험이라 적지 않음' : `기록에 적음: ${targets.length}주`);
