// 종합 점수 = 검색 관심도 + 최근 추세 + 접속 규모 를 더한 뒤(0~100), 70~100점 사이로 옮겨 적는다.
// 접속 규모 자료가 없는 주는 앞의 둘만으로 100점을 채운다.
const W_LEVEL = 50, W_TREND = 20, W_SITE = 30;
const FLOOR = 70;
const scale = (raw) => Math.round((FLOOR + raw * (100 - FLOOR) / 100) * 10) / 10;
const FEW = 100;   // 최근 8주 값의 합이 이보다 작으면 추세를 재기에 자료가 적다고 본다

export function trendPoints(e) {
  if (e.recent == null) return { pts: 0, change: null, few: true };
  if (e.hits < FEW || !e.before) return { pts: 0.5, change: null, few: true };
  const ratio = e.recent / e.before;
  return { pts: Math.min(1, Math.max(0, ratio - 0.5)), change: Math.round((ratio - 1) * 100), few: false };
}

// 접속 규모: 1만 위 안쪽이면 가득, 100만 위 밖이면 0. 순위의 자릿수(로그)로 잰다.
export function sitePoints(rank) {
  if (!rank) return 0;
  return Math.min(1, Math.max(0, (6 - Math.log10(rank)) / 2));
}

// 검색 관심도는 구글과 네이버를 함께 본다. 네이버 자료가 없는 주는 구글만 쓴다.
const MIX_G = 0.4, MIX_N = 0.6;

export function rank(entries) {
  const hasSite = entries.some((e) => e.site !== undefined);
  const hasNaver = entries.every((e) => e.naver);
  const k = hasSite ? 1 : 100 / (W_LEVEL + W_TREND);
  const top = Math.max(...entries.map((e) => e.recent || 0)) || 1;
  const nTop = hasNaver ? Math.max(...entries.map((e) => e.naver.recent || 0)) || 1 : 1;
  const pct = (v, t) => Math.round((v / t) * 1000) / 10;
  // 두 곳의 값을 각자 1위 대비 비율로 바꿔 섞는다
  const mix = (g, n) => (hasNaver ? MIX_G * ((g || 0) / top) + MIX_N * ((n || 0) / nTop) : (g || 0) / top);
  const mTop = Math.max(...entries.map((e) => mix(e.recent, e.naver?.recent))) || 1;
  const rows = entries.map((e) => {
    const gIndex = e.recent == null ? null : pct(e.recent, top);
    const nIndex = hasNaver ? pct(e.naver.recent || 0, nTop) : null;
    const none = e.recent == null && !hasNaver;
    const now = mix(e.recent, e.naver?.recent), prev = mix(e.before, e.naver?.before);
    const index = none ? null : pct(now, mTop);
    const level = index == null ? 0 : Math.sqrt(index / 100) * W_LEVEL * k;
    const t = hasNaver
      ? (prev > 0 && !((e.hits || 0) < FEW && (e.naver.recent || 0) < 5) ? { pts: Math.min(1, Math.max(0, now / prev - 0.5)), change: Math.round((now / prev - 1) * 100), few: false } : { pts: 0.5, change: null, few: true })
      : trendPoints(e);
    const trend = t.pts * W_TREND * k;
    const sitePts = hasSite ? sitePoints(e.site) * W_SITE : 0;
    return {
      ...e, index, gIndex, nIndex, change: t.change, few: t.few,
      levelPts: Math.round(level * 10) / 10, trendPts: Math.round(trend * 10) / 10, sitePts: Math.round(sitePts * 10) / 10,
      bars: (e.weekly || []).map((v) => pct(v, top)),
      total: scale(level + trend + sitePts),
    };
  });
  rows.sort((a, b) => b.total - a.total || (b.index || 0) - (a.index || 0) || a.name.localeCompare(b.name, 'ko'));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}
