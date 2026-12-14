// 업체 앱 아이콘(96px)을 Google Play 공개 페이지에서 받아 src/icon/<id>.png 로 둔다.
// 업체가 아이콘을 바꿨을 때만 손으로 돌린다: npm run icons
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const vendors = JSON.parse(await readFile(new URL('data/vendors.json', root), 'utf8'));
for (const v of vendors) {
  if (!v.play && !v.ios) { console.log(v.name, '앱 없음'); continue; }
  try {
    // 안드로이드 아이콘이 잘 안 보이는 곳은 vendors.json 에 iconFrom: "ios" 를 적어 아이폰 아이콘을 쓴다.
    if (v.iconFrom === 'ios' || !v.play) {
      const app = (await (await fetch(`https://itunes.apple.com/lookup?id=${v.ios}&country=kr`, { signal: AbortSignal.timeout(30000) })).json()).results[0];
      const img = await fetch(app.artworkUrl100.replace(/\/\d+x\d+bb\.\w+$/, '/96x96bb.png'), { signal: AbortSignal.timeout(30000) });
      if (!img.ok || !img.headers.get('content-type').includes('png')) throw new Error('그림 형식 ' + img.headers.get('content-type'));
      await writeFile(new URL(`src/icon/${v.id}.png`, root), Buffer.from(await img.arrayBuffer()));
      console.log(v.name, '받음(아이폰)');
      continue;
    }
    const html = await (await fetch(`https://play.google.com/store/apps/details?id=${v.play}&hl=ko&gl=KR`, { signal: AbortSignal.timeout(30000) })).text();
    const ld = html.match(/<script type="application\/ld\+json"[^>]*>([^<]+)</);
    const src = JSON.parse(ld[1]).image;
    const img = await fetch(src + '=s96', { signal: AbortSignal.timeout(30000) });
    if (!img.ok || !img.headers.get('content-type').includes('png')) throw new Error('그림 형식 ' + img.headers.get('content-type'));
    await writeFile(new URL(`src/icon/${v.id}.png`, root), Buffer.from(await img.arrayBuffer()));
    console.log(v.name, '받음');
  } catch (e) { console.log(v.name, '실패', e.message); }
}
