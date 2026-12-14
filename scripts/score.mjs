// 종합 점수 = 검색 관심도 70 + 최근 추세 30 을 더한 뒤(0~100), 70~100점 사이로 옮겨 적는다.
const FLOOR = 70;
const scale = (raw) => Math.round((FLOOR + raw * (100 - FLOOR) / 100) * 10) / 10;
const FEW = 100;   // 최근 8주 값의 합이 이보다 작으면 추세를 재기에 자료가 적다고 본다

export function trendPoints(e) {
  if (e.recent == null) return { pts: 0, change: null, few: true };
  if (e.hits < FEW || !e.before) return { pts: 15, change: null, few: true };
  const ratio = e.recent / e.before;
  return { pts: 30 * Math.min(1, Math.max(0, ratio - 0.5)), change: Math.round((ratio - 1) * 100), few: false };
}

export function rank(entries) {
  const top = Math.max(...entries.map((e) => e.recent || 0)) || 1;
  const rows = entries.map((e) => {
    const index = e.recent == null ? null : Math.round((e.recent / top) * 1000) / 10;
    const level = index == null ? 0 : Math.sqrt(index / 100) * 70;
    const t = trendPoints(e);
    return {
      ...e, index, change: t.change, few: t.few,
      levelPts: Math.round(level * 10) / 10, trendPts: Math.round(t.pts * 10) / 10,
      bars: (e.weekly || []).map((v) => Math.round((v / top) * 1000) / 10),
      total: scale(level + t.pts),
    };
  });
  rows.sort((a, b) => b.total - a.total || (b.index || 0) - (a.index || 0) || a.name.localeCompare(b.name, 'ko'));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}
