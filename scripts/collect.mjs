// 앱 마켓 공개 정보를 받아 이번 주 기록(data/weeks/<월요일>.json)을 만든다.
import { readFile, writeFile } from 'node:fs/promises';
import { mondayOf } from './week.mjs';

const root = new URL('..', import.meta.url);
const vendors = JSON.parse(await readFile(new URL('data/vendors.json', root), 'utf8'));

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: { 'Accept-Language': 'ko' }, signal: AbortSignal.timeout(30000) });
      if (res.status === 404) return null;
      if (res.ok) return await res.text();
    } catch { /* 다시 시도 */ }
    await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
  }
  throw new Error('응답 없음: ' + url);
}

async function ios(id) {
  if (!id) return null;
  const text = await get(`https://itunes.apple.com/lookup?id=${id}&country=kr`);
  const app = text && JSON.parse(text).results[0];
  if (!app) return null;
  return {
    rating: app.averageUserRating ?? null,
    count: app.userRatingCount ?? 0,
    updated: (app.currentVersionReleaseDate || '').slice(0, 10) || null,
  };
}

async function play(id) {
  if (!id) return null;
  const html = await get(`https://play.google.com/store/apps/details?id=${id}&hl=ko&gl=KR`);
  if (!html) return null;
  const ld = html.match(/<script type="application\/ld\+json"[^>]*>([^<]+)</);
  const agg = ld ? JSON.parse(ld[1]).aggregateRating : null;
  const day = html.match(/업데이트 날짜<\/div><div[^>]*>(\d{4})\. (\d{1,2})\. (\d{1,2})\./);
  const inst = html.match(/>([0-9.,]+(?:천|만|억)?\+)<\/div><div[^>]*>다운로드/);
  return {
    rating: agg ? Number(agg.ratingValue) : null,
    count: agg ? Number(agg.ratingCount) : 0,
    updated: day ? `${day[1]}-${day[2].padStart(2, '0')}-${day[3].padStart(2, '0')}` : null,
    installs: inst ? inst[1] : null,
  };
}

const week = mondayOf();
const entries = [];
const failed = [];
for (const v of vendors) {
  const entry = { id: v.id, name: v.name, ios: null, play: null };
  for (const [key, fn, arg] of [['ios', ios, v.ios], ['play', play, v.play]]) {
    try { entry[key] = await fn(arg); } catch (e) { failed.push(`${v.id}/${key}`); }
  }
  entries.push(entry);
  console.log(v.name, JSON.stringify(entry.ios), JSON.stringify(entry.play));
}

// 받지 못한 항목이 있으면 지난 기록의 값을 그대로 둔다.
if (failed.length) {
  console.error('받지 못함:', failed.join(', '));
  if (failed.length > vendors.length) process.exit(1);
}
await writeFile(new URL(`data/weeks/${week}.json`, root),
  JSON.stringify({ week, collectedAt: new Date().toISOString(), failed, entries }, null, 1) + '\n');
console.log('저장:', week);
