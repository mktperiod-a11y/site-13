// data/ 의 주간 기록으로 _site/ 를 만든다.  사용: node scripts/build.mjs [--base-path /site-13]
import { readFile, writeFile, mkdir, readdir, rm, copyFile } from 'node:fs/promises';
import { rank } from './score.mjs';
import { weekLabel } from './week.mjs';

const root = new URL('..', import.meta.url);
const arg = process.argv.indexOf('--base-path');
const BASE = arg > 0 ? process.argv[arg + 1].replace(/\/$/, '') : '';
const read = async (p) => JSON.parse(await readFile(new URL(p, root), 'utf8'));
const site = await read('data/site.json');
const vendors = await read('data/vendors.json');
const home = Object.fromEntries(vendors.map((v) => [v.id, v.home]));
const SITE = site.url.replace(/\/$/, '');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dot = (iso) => iso.replaceAll('-', '.');
const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);

// 주간 기록을 오래된 순으로 읽고, 앞 주와 견줘 변동을 붙인다.
const files = (await readdir(new URL('data/weeks/', root))).filter((f) => f.endsWith('.json')).sort();
const weeks = [];
for (const f of files) {
  const w = await read('data/weeks/' + f);
  const rows = rank(w.entries);
  const prev = weeks.length ? weeks[weeks.length - 1] : null;
  for (const r of rows) {
    const before = prev && prev.rows.find((p) => p.id === r.id);
    r.move = !prev ? null : before ? before.rank - r.rank : 'new';
  }
  weeks.push({ week: w.week, label: weekLabel(w.week), rows, first: !prev });
}
if (!weeks.length) throw new Error('주간 기록이 없습니다. npm run collect 를 먼저 돌리세요.');
const latest = weeks[weeks.length - 1];

function moveCell(m) {
  if (m === null || m === 0) return '<span class="dim">-</span>';
  if (m === 'new') return '<span class="new">신규</span>';
  return m > 0 ? `<span class="up">▲${m}</span>` : `<span class="down">▼${-m}</span>`;
}

function changeCell(r) {
  if (r.index == null) return '확인 안 됨';
  if (r.few) return '<span class="dim">자료 적음</span>';
  if (r.change === 0) return '<span class="dim">0%</span>';
  return r.change > 0 ? `<span class="up">+${r.change}%</span>` : `<span class="down">${r.change}%</span>`;
}

function table(w) {
  const body = w.rows.map((r) => `<tr${r.rank <= 3 ? ' class="top"' : ''}><td>${r.rank}</td><td>${moveCell(r.move)}</td>` +
    `<td class="name"><a href="${esc(home[r.id])}" rel="nofollow noopener">${esc(r.name)}</a></td>` +
    `<td class="num">${r.total.toFixed(1)}</td><td class="num">${r.index == null ? '-' : r.index.toFixed(1)}${r.stale ? '*' : ''}</td>` +
    `<td class="num">${changeCell(r)}</td></tr>`).join('\n');
  return `<table>
<tr><th>순위</th><th>변동</th><th>웹하드</th><th>점수</th><th>검색 관심도</th><th>4주 전 대비</th></tr>
${body}
</table>${w.rows.some((r) => r.stale) ? '\n<p class="note">* 이번 주에 새 값을 받지 못해 지난 주 값을 썼습니다.</p>' : ''}`;
}

function page({ path, title, desc, body }) {
  const url = SITE + path;
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="index, follow">${path === '/' && site.naverVerify ? `\n<meta name="naver-site-verification" content="${esc(site.naverVerify)}">` : ''}
<link rel="canonical" href="${url}">
<link rel="alternate" type="application/rss+xml" title="${esc(site.name)}" href="${SITE}/rss.xml">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:locale" content="ko_KR">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${SITE}/og.png">
<link rel="icon" type="image/svg+xml" href="${BASE}/favicon.svg">
<link rel="stylesheet" href="${BASE}/style.css">
</head>
<body>
<div id="wrap">
<div id="top"><b><a href="${BASE}/">${esc(site.name)}</a></b><span>${esc(site.slogan)}</span></div>
<div id="menu"><a href="${BASE}/">이번 주 순위</a><a href="${BASE}/week/">지난 순위</a><a href="${BASE}/about/">순위 매기는 법</a></div>
${body}
<div id="foot">${esc(site.name)} · 순위는 구글 트렌드에 공개된 검색 관심도로 계산합니다. 자료의 양이나 내용은 평가하지 않습니다.${site.operator ? `<br>운영: ${esc(site.operator)}` : ''}${site.contact ? `<br>정정·삭제 요청: ${esc(site.contact)}` : ''}</div>
</div>
</body>
</html>
`;
}

const notes = (w) => `<ul class="note">
<li>점수는 100점 만점입니다. 검색 관심도 70점과 최근 추세 30점을 더합니다. <a href="${BASE}/about/">자세히 보기</a></li>
<li>검색 관심도는 구글에서 업체 이름을 찾은 정도입니다. 최근 4주 기준이고, 가장 많이 찾은 곳이 100입니다.</li>
<li>4주 전 대비는 최근 4주와 그 앞 4주를 견준 값입니다.</li>
<li>${w.first ? '첫 집계라서 변동은 다음 주부터 표시됩니다.' : '변동은 바로 앞 주 순위와 견준 값입니다.'}</li>
</ul>`;

const out = new URL('_site/', root);
await rm(out, { recursive: true, force: true });
const pages = [];
async function emit(path, html) {
  const dir = new URL('.' + path, out);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL('index.html', dir), html);
  pages.push(path);
}

const top3 = latest.rows.slice(0, 3).map((r) => r.name).join(', ');
await emit('/', page({
  path: '/',
  title: `${site.name} - 웹하드 순위 (${latest.label})`,
  desc: `${site.name}는 웹하드 ${latest.rows.length}곳의 순위를 매주 월요일에 새로 매깁니다. ${latest.label} 1~3위는 ${top3}입니다.`,
  body: `<h1>${latest.label} 웹하드 순위</h1>
<p class="stamp">집계일 ${dot(latest.week)} (월) · 다음 갱신 ${dot(addDays(latest.week, 7))} (월)</p>
${table(latest)}
${notes(latest)}
<h2>지난 순위</h2>
<ul class="plain">
${weeks.slice().reverse().slice(0, 8).map((w) => `<li><a href="${BASE}/week/${w.week}/">${w.label}</a> - 1위 ${esc(w.rows[0].name)}</li>`).join('\n')}
</ul>`,
}));

for (const w of weeks) {
  await emit(`/week/${w.week}/`, page({
    path: `/week/${w.week}/`,
    title: `${w.label} 웹하드 순위 - ${site.name}`,
    desc: `${w.label} 웹하드 순위 기록입니다. 1위 ${w.rows[0].name}, 2위 ${w.rows[1].name}, 3위 ${w.rows[2].name}.`,
    body: `<h1>${w.label} 웹하드 순위</h1>
<p class="stamp">집계일 ${dot(w.week)} (월) · 이 주의 기록은 바뀌지 않습니다.</p>
${table(w)}
${notes(w)}`,
  }));
}

await emit('/week/', page({
  path: '/week/',
  title: `지난 웹하드 순위 모음 - ${site.name}`,
  desc: `${site.name}가 매주 기록한 웹하드 순위를 주차별로 모았습니다.`,
  body: `<h1>지난 순위</h1>
<p class="stamp">매주 월요일 순위를 그대로 남겨 둡니다.</p>
<table>
<tr><th>주차</th><th>1위</th><th>2위</th><th>3위</th></tr>
${weeks.slice().reverse().map((w) => `<tr><td><a href="${BASE}/week/${w.week}/">${w.label}</a></td>${w.rows.slice(0, 3).map((r) => `<td>${esc(r.name)}</td>`).join('')}</tr>`).join('\n')}
</table>`,
}));

await emit('/about/', page({
  path: '/about/',
  title: `순위 매기는 법 - ${site.name}`,
  desc: `${site.name}의 웹하드 순위가 어떤 자료로 어떻게 계산되는지 적었습니다.`,
  body: `<h1>순위 매기는 법</h1>
<p class="stamp">누구나 직접 확인할 수 있는 숫자만 씁니다.</p>
<h2>어디서 가져오나</h2>
<ul class="plain">
<li>구글 트렌드에 공개된 검색 관심도입니다. 지역은 대한민국, 기간은 최근 3개월입니다.</li>
<li>검색어는 업체 이름 하나뿐입니다. 매주 월요일 아침에 자동으로 다시 받아 옵니다.</li>
<li>구글 검색만 반영합니다. 네이버나 다음에서 찾은 횟수는 들어 있지 않습니다.</li>
</ul>
<h2>점수 (100점 만점)</h2>
<table>
<tr><th>항목</th><th>배점</th><th>계산</th></tr>
<tr><td>검색 관심도</td><td>70</td><td class="name">최근 4주 동안 업체 이름을 찾은 정도입니다. 가장 많이 찾은 곳을 100으로 두고 견줍니다. 큰 곳만 유리하지 않도록 제곱근으로 줄여서 반영합니다.</td></tr>
<tr><td>최근 추세</td><td>30</td><td class="name">최근 4주를 그 앞 4주와 견줍니다. 같으면 15점, 50% 넘게 늘면 30점, 절반 아래로 줄면 0점입니다. 찾는 사람이 너무 적어 추세를 재기 어려운 곳은 15점으로 두고 "자료 적음"으로 적습니다.</td></tr>
</table>
<h2>알아 둘 점</h2>
<ul class="plain">
<li>많이 찾는다고 꼭 좋은 곳은 아닙니다. 이 순위는 요즘 사람들이 어디를 많이 찾는지를 보여 줍니다.</li>
<li>자료가 얼마나 많은지, 어떤 자료가 있는지는 평가하지 않습니다.</li>
<li>돈을 받고 순위를 올리거나 내리지 않습니다.</li>
</ul>
<h2>틀린 내용이 있다면</h2>
<p>${site.contact ? `${esc(site.contact)} 로 알려 주세요. 확인한 뒤 다음 집계에 고칩니다.` : '확인한 뒤 다음 집계에 고칩니다.'}</p>`,
}));

await writeFile(new URL('404.html', out), page({
  path: '/404.html',
  title: `없는 페이지 - ${site.name}`,
  desc: '찾는 페이지가 없습니다.',
  body: `<h1>없는 페이지입니다</h1><p><a href="${BASE}/">이번 주 순위로 가기</a></p>`,
}).replace('content="index, follow"', 'content="noindex"'));

for (const f of ['style.css', 'favicon.svg', 'og.png']) {
  await copyFile(new URL('src/' + f, root), new URL(f, out)).catch(() => {});
}

await writeFile(new URL('robots.txt', out), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
await writeFile(new URL('sitemap.xml', out), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `<url><loc>${SITE}${p}</loc><lastmod>${p.startsWith('/week/2') ? p.slice(6, 16) : latest.week}</lastmod></url>`).join('\n')}
</urlset>
`);
await writeFile(new URL('rss.xml', out), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${esc(site.name)}</title>
<link>${SITE}/</link>
<description>${esc(site.slogan)}</description>
<language>ko</language>
${weeks.slice().reverse().slice(0, 20).map((w) => `<item>
<title>${w.label} 웹하드 순위</title>
<link>${SITE}/week/${w.week}/</link>
<guid>${SITE}/week/${w.week}/</guid>
<pubDate>${new Date(w.week + 'T00:00:00+09:00').toUTCString()}</pubDate>
<description>${esc(w.rows.slice(0, 5).map((r) => `${r.rank}위 ${r.name} (${r.total.toFixed(1)}점)`).join(', '))}</description>
</item>`).join('\n')}
</channel></rss>
`);
console.log(`만듦: ${pages.length}쪽, 최신 ${latest.label}`);
