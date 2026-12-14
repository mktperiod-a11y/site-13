import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { blendedRating, freshness, rank } from '../scripts/score.mjs';
import { mondayOf, weekLabel } from '../scripts/week.mjs';

test('주차 계산', () => {
  assert.equal(mondayOf(new Date('2026-12-14T00:30:00+09:00')), '2026-12-14');
  assert.equal(mondayOf(new Date('2026-12-20T23:00:00+09:00')), '2026-12-14');
  assert.equal(weekLabel('2026-12-14'), '2026년 12월 3주차');
  assert.equal(weekLabel('2026-11-30'), '2026년 12월 1주차');
});

test('평가가 적으면 평점이 3.0 쪽으로 당겨진다', () => {
  const few = blendedRating([{ rating: 5, count: 2 }]).avg;
  const many = blendedRating([{ rating: 5, count: 5000 }]).avg;
  assert.ok(few < 3.1 && many > 4.9);
  assert.equal(blendedRating([null, null]).avg, null);
});

test('최근 관리 점수와 순위', () => {
  assert.deepEqual([10, 60, 150, 300, 500].map(freshness), [25, 18, 10, 5, 0]);
  const rows = rank([
    { id: 'a', name: '가', ios: null, play: { rating: 3, count: 50, updated: '2025-01-01' } },
    { id: 'b', name: '나', ios: null, play: { rating: 4.8, count: 9000, updated: '2026-12-01' } },
    { id: 'c', name: '다', ios: null, play: null },
  ], '2026-12-14');
  assert.deepEqual(rows.map((r) => r.id), ['b', 'a', 'c']);
  assert.equal(rows[2].total, 0);
});

test('빌드 결과의 내부 링크가 끊기지 않는다', () => {
  execFileSync('node', ['scripts/build.mjs', '--base-path', '/p'], { stdio: 'pipe' });
  const seen = new Set();
  const visit = (path) => {
    if (seen.has(path)) return;
    seen.add(path);
    const file = '_site' + path + (path.endsWith('/') ? 'index.html' : '');
    assert.ok(existsSync(file), '없는 파일: ' + file);
    if (!file.endsWith('.html')) return;
    for (const m of readFileSync(file, 'utf8').matchAll(/(?:href|src)="\/p(\/[^"]*)"/g)) visit(m[1]);
  };
  visit('/');
  assert.ok(seen.size >= 5);
});
