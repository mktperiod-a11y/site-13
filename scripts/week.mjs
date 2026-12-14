// 주 단위 날짜 계산. 한 주는 월요일에 시작하고, 목요일이 든 달의 주차로 센다.
const DAY = 86400000;
const KST = 9 * 3600000;

export function mondayOf(now = new Date()) {
  const k = new Date(now.getTime() + KST);
  const back = (k.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - back * DAY)
    .toISOString().slice(0, 10);
}

export function weekLabel(monday) {
  const thu = new Date(Date.parse(monday + 'T00:00:00Z') + 3 * DAY);
  const nth = Math.floor((thu.getUTCDate() - 1) / 7) + 1;
  return `${thu.getUTCFullYear()}년 ${thu.getUTCMonth() + 1}월 ${nth}주차`;
}

export function daysBetween(fromIso, toIso) {
  return Math.round((Date.parse(toIso.slice(0, 10)) - Date.parse(fromIso.slice(0, 10))) / DAY);
}

// 주가 속한 해·달·주차 (목요일 기준)
export function weekParts(monday) {
  const thu = new Date(Date.parse(monday + 'T00:00:00Z') + 3 * DAY);
  return { year: thu.getUTCFullYear(), month: thu.getUTCMonth() + 1, nth: Math.floor((thu.getUTCDate() - 1) / 7) + 1 };
}
