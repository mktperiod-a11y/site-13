// 업체 앱 아이콘(96px)을 Google Play 공개 페이지에서 받아 src/icon/<id>.png 로 둔다.
// 업체가 아이콘을 바꿨을 때만 손으로 돌린다: npm run icons
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const vendors = JSON.parse(await readFile(new URL('data/vendors.json', root), 'utf8'));
for (const v of vendors) {
  if (!v.play) { console.log(v.name, '앱 없음'); continue; }
  try {
    const html = await (await fetch(`https://play.google.com/store/apps/details?id=${v.play}&hl=ko&gl=KR`, { signal: AbortSignal.timeout(30000) })).text();
    const ld = html.match(/<script type="application\/ld\+json"[^>]*>([^<]+)</);
    const src = JSON.parse(ld[1]).image;
    const img = await fetch(src + '=s96', { signal: AbortSignal.timeout(30000) });
    if (!img.ok || !img.headers.get('content-type').includes('png')) throw new Error('그림 형식 ' + img.headers.get('content-type'));
    await writeFile(new URL(`src/icon/${v.id}.png`, root), Buffer.from(await img.arrayBuffer()));
    console.log(v.name, '받음');
  } catch (e) { console.log(v.name, '실패', e.message); }
}
