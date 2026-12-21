import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  COLOR_HISTORY_KEY, colorAccuracy, colorStatistics, colorViewPhase, dailyColor, hexToRgb,
  loadColorHistory, loadColorView, mixPigments, resetColorGame, rgbToHex, saveColorResult, saveColorView,
} from '../src/utils/colorPicker.js';
import { centralDate } from '../src/utils/centralDate.js';
import { routeFromHash, titleForRoute } from '../src/utils/routes.js';
import { HISTORY_KEY } from '../src/utils/storage.js';

beforeEach(() => {
  const data = new Map();
  globalThis.localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
});

test('the daily seed is stable and changes at Central midnight in winter and summer', () => {
  assert.equal(centralDate(new Date('2026-12-18T05:59:59Z')), '2026-12-17');
  assert.equal(centralDate(new Date('2026-12-18T06:00:00Z')), '2026-12-18');
  assert.equal(centralDate(new Date('2026-07-04T05:00:00Z')), '2026-07-04');
  assert.deepEqual(dailyColor('2026-12-18'), {
    date: '2026-12-18', ryb: [15, 94, 75], tone: 0, rgb: [71, 144, 47], hex: '#47902F',
  });
  assert.notEqual(dailyColor('2026-12-17').hex, dailyColor('2026-12-18').hex);
  assert.throws(() => dailyColor('2026-02-30'), /valid YYYY-MM-DD/);
});

test('RYB combines pigments and the daily color is reachable with whole-number sliders', () => {
  assert.deepEqual(mixPigments([0, 0, 0]), [255, 255, 255]);
  const [red, green, blue] = mixPigments([0, 100, 100]);
  assert.ok(green > red && green > blue);
  const [orangeRed, orangeGreen, orangeBlue] = mixPigments([100, 100, 0]);
  assert.ok(orangeRed > orangeGreen && orangeGreen > orangeBlue);
  const target = dailyColor('2026-12-22');
  assert.notEqual(target.tone, 0);
  assert.equal(colorAccuracy(target.rgb, mixPigments(target.ryb, target.tone)), 100);
});

test('tone lightens toward white and darkens toward black without altering the neutral mix', () => {
  const pigments = [100, 0, 0];
  assert.deepEqual(mixPigments(pigments, 0), [255, 0, 0]);
  assert.deepEqual(mixPigments(pigments, 50), [255, 128, 128]);
  assert.deepEqual(mixPigments(pigments, -50), [128, 0, 0]);
  assert.deepEqual(mixPigments(pigments, 100), [255, 255, 255]);
  assert.deepEqual(mixPigments(pigments, -100), [0, 0, 0]);
});

test('an RGB-era score retains its original target and unfinished RGB views start fresh', () => {
  localStorage.setItem(COLOR_HISTORY_KEY, JSON.stringify({
    '2026-12-18': { guess: '#27EFC0', score: 100, completedAt: '2026-12-18T20:00:00Z' },
  }));
  const [previous] = loadColorHistory();
  assert.equal(previous.target, '#27EFC0');
  assert.equal(previous.score, 100);
  localStorage.setItem('3-oclock:color-view:v1', JSON.stringify({ date: '2026-12-19', deadline: 9_000 }));
  assert.equal(loadColorView('2026-12-19', 2_000), null);
});

test('RGB and hex conversion is exact', () => {
  assert.equal(rgbToHex([0, 136, 255]), '#0088FF');
  assert.deepEqual(hexToRgb('  #6188a8 '), [97, 136, 168]);
  assert.equal(hexToRgb('#abc'), null);
});

test('accuracy measures normalized RGB distance with clear endpoints', () => {
  assert.equal(colorAccuracy([0, 0, 0], [0, 0, 0]), 100);
  assert.equal(colorAccuracy([0, 0, 0], [255, 255, 255]), 0);
  assert.equal(colorAccuracy([0, 0, 0], [255, 0, 0]), 42);
});

test('the memorization pause survives reload until two seconds have elapsed', () => {
  assert.equal(loadColorView('2026-12-18', 1_000), null);
  assert.equal(saveColorView('2026-12-18', 9_000), true);
  assert.equal(loadColorView('2026-12-18', 2_000), 9_000);
  assert.equal(colorViewPhase(loadColorView('2026-12-18', 9_001), 9_001), 'pause');
  assert.equal(loadColorView('2026-12-18', 11_000), 0);
  assert.equal(saveColorView('2026-12-18', 0), true);
  assert.equal(loadColorView('2026-12-18', 2_000), 0);
  assert.equal(loadColorView('2026-12-19', 2_000), null);
});

test('restarting clears only today’s view and score and lets a new score replace it', () => {
  const today = dailyColor('2026-12-18');
  const previous = saveColorResult(dailyColor('2026-12-17'), [0, 0, 0]).result;
  saveColorView(today.date, 9_000);
  saveColorResult(today, today.rgb);
  assert.equal(resetColorGame(today.date), true);
  assert.equal(loadColorView(today.date), null);
  assert.deepEqual(loadColorHistory(), [previous]);
  assert.notEqual(saveColorResult(today, [0, 0, 0]).result.score, 100);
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
  assert.equal(titleForRoute('color-picker'), "Color Picker — 3 o'Clock");
});
