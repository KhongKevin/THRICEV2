import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  colorAccuracy, colorStatistics, dailyColor, hexToRgb, loadColorHistory, loadColorView,
  rgbFromWheel, rgbToHex, saveColorResult, saveColorView, wheelFromRgb,
} from '../src/utils/colorPicker.js';
import { centralDate } from '../src/utils/centralDate.js';
import { routeFromHash, titleForRoute } from '../src/utils/routes.js';
import { HISTORY_KEY } from '../src/utils/storage.js';

beforeEach(() => {
  const data = new Map();
  globalThis.localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
});

test('the daily seed is stable and changes at Central midnight in winter and summer', () => {
  assert.equal(centralDate(new Date('2026-12-18T05:59:59Z')), '2026-12-17');
  assert.equal(centralDate(new Date('2026-12-18T06:00:00Z')), '2026-12-18');
  assert.equal(centralDate(new Date('2026-07-04T05:00:00Z')), '2026-07-04');
  assert.deepEqual(dailyColor('2026-12-18'), { date: '2026-12-18', rgb: [39, 239, 192], hex: '#27EFC0' });
  assert.notEqual(dailyColor('2026-12-17').hex, dailyColor('2026-12-18').hex);
  assert.throws(() => dailyColor('2026-02-30'), /valid YYYY-MM-DD/);
});

test('RGB and hex conversion is exact and wheel selection agrees with primary colors', () => {
  assert.equal(rgbToHex([0, 136, 255]), '#0088FF');
  assert.deepEqual(hexToRgb('  #6188a8 '), [97, 136, 168]);
  assert.equal(hexToRgb('#abc'), null);
  for (const [hue, rgb] of [[0, [255, 0, 0]], [120, [0, 255, 0]], [240, [0, 0, 255]]]) {
    assert.deepEqual(rgbFromWheel(hue, 1), rgb);
    assert.deepEqual(wheelFromRgb(rgb), { hue, saturation: 1 });
  }
  assert.deepEqual(rgbFromWheel(90, 0), [128, 128, 128]);
});

test('accuracy measures normalized RGB distance with clear endpoints', () => {
  assert.equal(colorAccuracy([0, 0, 0], [0, 0, 0]), 100);
  assert.equal(colorAccuracy([0, 0, 0], [255, 255, 255]), 0);
  assert.equal(colorAccuracy([0, 0, 0], [255, 0, 0]), 42);
});

test('the memorization window cannot reopen after acknowledgement or expiry', () => {
  assert.equal(loadColorView('2026-12-18', 1_000), null);
  assert.equal(saveColorView('2026-12-18', 9_000), true);
  assert.equal(loadColorView('2026-12-18', 2_000), 9_000);
  assert.equal(loadColorView('2026-12-18', 9_001), 0);
  assert.equal(saveColorView('2026-12-18', 0), true);
  assert.equal(loadColorView('2026-12-18', 2_000), 0);
  assert.equal(loadColorView('2026-12-19', 2_000), null);
});

test('history keeps one score per date and leaves Trivia results intact', () => {
  localStorage.setItem(HISTORY_KEY, '{"2026-12-18":{"score":12,"maxScore":15}}');
  const today = dailyColor('2026-12-18');
  const yesterday = dailyColor('2026-12-17');
  const completed = '2026-12-18T20:00:00Z';
  const first = saveColorResult(today, today.rgb, completed);
  assert.equal(first.saved, true);
  assert.deepEqual(saveColorResult(today, [0, 0, 0], completed), first);
  const second = saveColorResult(yesterday, [0, 0, 0], completed);
  assert.deepEqual(loadColorHistory(), [first.result, second.result]);
  assert.deepEqual(colorStatistics(loadColorHistory()), {
    played: 2, best: 100, average: Math.round((100 + second.result.score) / 2),
  });
  assert.equal(JSON.parse(localStorage.getItem(HISTORY_KEY))['2026-12-18'].score, 12);
});

test('Color Picker has a bookmarkable hash route', () => {
  assert.equal(routeFromHash('#/color-picker?source=nav'), 'color-picker');
  assert.equal(titleForRoute('color-picker'), 'Color Picker — Third Time');
});
