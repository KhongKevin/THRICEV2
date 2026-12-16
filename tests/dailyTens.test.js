import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearDailyTensGame,
  newDailyTensGame,
  restoreDailyTensGame,
  saveDailyTensGame,
  shareDailyTensResult,
  submitDailyTensGuess,
  validateDailyTensPuzzle,
} from '../src/utils/dailyTens.js';
import { routeFromHash, titleForRoute } from '../src/utils/routes.js';

const puzzle = {
  date: '2026-12-15',
  id: 953,
  title: 'Asian Countries by GDP',
  metric: 'Gross domestic product, largest first',
  answers: [
    ['China'], ['Japan'], ['India'], ['South Korea'], ['Turkey'], ['Indonesia'],
    ['Saudi Arabia'], ['Israel'], ['Singapore'], ['United Arab Emirates'],
  ],
  source: {
    name: 'Daily Tens',
    url: 'https://dailytens.com/',
    rankingName: 'Example ranking (2026)',
    rankingUrl: 'https://example.com/ranking',
    answerType: 'asianCountries',
    retrievedAt: '2026-12-15T06:00:00Z',
  },
};

beforeEach(() => {
  const data = new Map();
  globalThis.localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
});

test('Daily Tens route remains bookmarkable on GitHub Pages', () => {
  assert.equal(routeFromHash('#/daily-tens'), 'daily-tens');
  assert.equal(routeFromHash('#daily-tens?from=nav'), 'daily-tens');
  assert.equal(titleForRoute('daily-tens'), 'Daily Tens — Third Time');
});

test('puzzle validation enforces the dated imported data contract', () => {
  assert.deepEqual(validateDailyTensPuzzle(structuredClone(puzzle)), puzzle);
  for (const change of [
    (value) => { value.answers.pop(); },
    (value) => { value.answers[1] = ['China']; },
    (value) => { value.source.url = 'https://example.com/'; },
    (value) => { value.source.rankingUrl = 'http://example.com/'; },
    (value) => { value.date = '2026-02-30'; },
  ]) {
    const invalid = structuredClone(puzzle);
    change(invalid);
    assert.throws(() => validateDailyTensPuzzle(invalid), /Invalid Daily Tens puzzle/);
  }
});

test('hits fill ranked slots while five unique misses finish the game', () => {
  let state = newDailyTensGame();
  let result = submitDailyTensGuess(state, puzzle, '  SOUTH KOREA ');
  assert.equal(result.status, 'hit');
  assert.deepEqual(result.state.found, [3]);
  state = result.state;
  assert.equal(submitDailyTensGuess(state, puzzle, 'South Korea').status, 'repeat');
  for (const guess of ['France', 'Spain', 'Italy', 'Germany', 'Brazil']) {
    result = submitDailyTensGuess(state, puzzle, guess);
    state = result.state;
  }
  assert.equal(state.misses, 5);
  assert.equal(state.finished, true);
});

test('saved progress is reconstructed from guesses and rejects tampering', () => {
  let state = submitDailyTensGuess(newDailyTensGame(), puzzle, 'Japan').state;
  state = submitDailyTensGuess(state, puzzle, 'France').state;
  assert.deepEqual(restoreDailyTensGame({ id: 953, date: puzzle.date, guesses: state.guesses }, puzzle), state);
  assert.deepEqual(restoreDailyTensGame({ id: 952, date: puzzle.date, guesses: state.guesses }, puzzle), newDailyTensGame());
  assert.deepEqual(restoreDailyTensGame({ id: 953, date: puzzle.date, guesses: ['Japan', 'Japan'] }, puzzle), newDailyTensGame());
});

test('share text reports found ranks without exposing missing answers', () => {
  const state = submitDailyTensGuess(newDailyTensGame(), puzzle, 'India').state;
  const text = shareDailyTensResult(puzzle, state, 'https://example.com/#/daily-tens');
  assert.match(text, /Daily Tens · 2026-12-15 · 1\/10/);
  assert.match(text, /⬜⬜🟩⬜⬜/);
  assert.doesNotMatch(text, /India/);
});

test('Daily Tens reset removes only the dated saved attempt', () => {
  const state = submitDailyTensGuess(newDailyTensGame(), puzzle, 'Japan').state;
  assert.equal(saveDailyTensGame(puzzle, state), true);
  localStorage.setItem('unrelated', 'keep');
  assert.equal(clearDailyTensGame(puzzle), true);
  assert.equal(localStorage.getItem('unrelated'), 'keep');
  assert.equal(localStorage.getItem(`third-time:daily-tens:v1:${puzzle.date}`), null);
});
