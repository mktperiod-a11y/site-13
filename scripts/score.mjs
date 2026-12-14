// 종합 점수(100점) = 평점 50 + 평가 참여 25 + 최근 관리 25
import { daysBetween } from './week.mjs';

const PRIOR_N = 100;   // 평가가 적은 앱은 3.0점 쪽으로 당긴다
const PRIOR_AVG = 3.0;

export function blendedRating(stores) {
  let sum = 0, n = 0;
  for (const s of stores) {
    if (s && s.rating > 0 && s.count > 0) { sum += s.rating * s.count; n += s.count; }
  }
  if (!n) return { avg: null, count: 0 };
  return { avg: (sum + PRIOR_AVG * PRIOR_N) / (n + PRIOR_N), count: n };
}

export function freshness(days) {
  if (days == null) return 0;
  if (days <= 30) return 25;
  if (days <= 90) return 18;
  if (days <= 180) return 10;
  if (days <= 365) return 5;
  return 0;
}

export function scoreVendor(entry, weekDate) {
  const stores = [entry.ios, entry.play];
  const { avg, count } = blendedRating(stores);
  const ratingPts = avg == null ? 0 : ((avg - 1) / 4) * 50;
  const crowdPts = count ? Math.min(1, Math.log10(count + 1) / 5) * 25 : 0;
  const dates = stores.map((s) => s && s.updated).filter(Boolean).sort();
  const latest = dates.length ? dates[dates.length - 1] : null;
  const freshPts = freshness(latest ? daysBetween(latest, weekDate) : null);
  return {
    total: Math.round((ratingPts + crowdPts + freshPts) * 10) / 10,
    rating: avg == null ? null : Math.round(avg * 100) / 100,
    count, latest,
  };
}

export function rank(entries, weekDate) {
  const rows = entries.map((e) => ({ ...e, ...scoreVendor(e, weekDate) }));
  rows.sort((a, b) => b.total - a.total || b.count - a.count || a.name.localeCompare(b.name, 'ko'));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}
