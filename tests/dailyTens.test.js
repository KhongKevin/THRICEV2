import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearDailyTensGame,
  filterDailyTensChoices,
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
  possibleAnswers: [
    'Brazil', 'China', 'France', 'Germany', 'India', 'Indonesia', 'Israel', 'Italy',
    'Japan', 'North Korea', 'Saudi Arabia', 'Singapore', 'South Korea', 'Spain', 'Turkey',
    'United Arab Emirates',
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
  assert.equal(titleForRoute('daily-tens'), "Daily Tens — 3 o'Clock");
});

test('puzzle validation enforces the dated imported data contract', () => {
  assert.deepEqual(validateDailyTensPuzzle(structuredClone(puzzle)), puzzle);
  for (const change of [
    (value) => { value.answers.pop(); },
    (value) => { value.answers[1] = ['China']; },
    (value) => { value.source.url = 'https://example.com/'; },
    (value) => { value.source.rankingUrl = 'http://example.com/'; },
    (value) => { value.date = '2026-02-30'; },
    (value) => { value.possibleAnswers.splice(1, 1); },
    (value) => { value.possibleAnswers.push('CHINA'); },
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

test('Daily Tens corrects unique eligible typos and leaves invalid guesses free', () => {
  const empty = newDailyTensGame();
  const hit = submitDailyTensGuess(empty, puzzle, 'Soth Korea');
  assert.equal(hit.status, 'hit');
  assert.equal(hit.corrected, true);
  assert.deepEqual(hit.state.guesses, ['South Korea']);
  assert.equal(submitDailyTensGuess(hit.state, puzzle, 'South Korea').status, 'repeat');
  assert.equal(submitDailyTensGuess(empty, puzzle, 'North Korea').status, 'miss');
  const validMiss = submitDailyTensGuess(empty, puzzle, 'Brzail');
  assert.equal(validMiss.status, 'miss');
  assert.equal(validMiss.name, 'Brazil');
  for (const guess of ['Puerto Rico', 'Korea', '.*']) {
    const result = submitDailyTensGuess(empty, puzzle, guess);
    assert.strictEqual(result.state, empty);
  }
});

test('equally close names are free and category search includes unranked entries', () => {
  const empty = newDailyTensGame();
  const withSimilarNames = { ...puzzle, possibleAnswers: [...puzzle.possibleAnswers, 'Mali', 'Bali'] };
  assert.equal(submitDailyTensGuess(empty, withSimilarNames, 'Tali').status, 'unlisted');
  assert.deepEqual(filterDailyTensChoices(puzzle.possibleAnswers, 'korea'), ['North Korea', 'South Korea']);
  assert.deepEqual(filterDailyTensChoices(puzzle.possibleAnswers, 'tur-KÉY'), ['Turkey']);
});

test('old saves keep ranked hits and valid misses without autocorrecting old invalid guesses', () => {
  const saved = { id: puzzle.id, date: puzzle.date, guesses: ['Japan', 'Brzail', 'France', 'Puerto Rico'] };
  const restored = restoreDailyTensGame(saved, puzzle);
  assert.deepEqual(restored.guesses, ['Japan', 'France']);
  assert.deepEqual(restored.found, [1]);
  assert.equal(restored.misses, 1);
  assert.deepEqual(restoreDailyTensGame({ ...saved, version: 2 }, puzzle), newDailyTensGame());
});

test('share text reports found ranks without exposing missing answers', () => {
  const state = submitDailyTensGuess(newDailyTensGame(), puzzle, 'India').state;
  const text = shareDailyTensResult(puzzle, state, 'https://example.com/#/daily-tens');
  assert.ok(text.startsWith("3 o'Clock Daily Tens"));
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
  assert.equal(localStorage.getItem('3-oclock:daily-tens:v1:' + puzzle.date), null);
});
