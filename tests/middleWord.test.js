import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createMiddleWordState,
  findWordIndex,
  getMiddleWordBounds,
  middleWordReducer,
  normalizeMiddleWordGuess,
  restoreMiddleWordState,
  validateMiddleWordPuzzle,
} from '../src/utils/middleWord.js';
import {
  MIDDLE_WORD_STATE_KEY,
  clearMiddleWordGame,
  loadMiddleWordGame,
  saveMiddleWordGame,
} from '../src/utils/middleWordStorage.js';
import { routeFromHash, titleForRoute } from '../src/utils/routes.js';

const puzzle = {
  date: '2026-12-13',
  title: 'Today’s Middle Word',
  target: 'banana',
  targetIndex: 2,
  lower: 'ant',
  upper: 'dog',
  words: ['ant', 'apple', 'banana', 'cat', 'dog'],
  source: {
    name: 'Example source',
    url: 'https://example.com/game',
    assetUrl: 'https://example.com/game/daily.js?v=test',
    sourceDay: 182,
    sourceIndex: 0,
    retrievedAt: '2026-12-13T18:00:00.000Z',
  },
  dictionary: {
    name: 'Example dictionary',
    url: 'https://example.com/dictionary',
    fileUrl: 'https://example.com/dictionary.txt',
    commit: 'a'.repeat(40),
    license: 'MIT',
    totalWords: 5,
    range: 2,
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

test('hash routes stay bookmarkable on GitHub Pages and unknown routes fall back safely', () => {
  assert.equal(routeFromHash('#/middle-word'), 'middle-word');
  assert.equal(routeFromHash('#middle-word'), 'middle-word');
  assert.equal(routeFromHash('#/middle-word?from=nav'), 'middle-word');
  assert.equal(routeFromHash(''), 'trivia');
  assert.equal(routeFromHash('#/not-a-game'), 'trivia');
  assert.equal(titleForRoute('middle-word'), 'Middle Word — Third Time');
  assert.equal(titleForRoute('trivia'), 'Third Time — Daily Trivia');
});

test('puzzle validation enforces an exact sorted window centered on the target', () => {
  assert.equal(validateMiddleWordPuzzle(structuredClone(puzzle)).target, 'banana');
  for (const change of [
    (value) => { value.words[2] = 'berry'; },
    (value) => { value.words[1] = 'cat'; },
    (value) => { value.upper = 'zebra'; },
    (value) => { value.words.pop(); },
    (value) => { value.source.sourceDay = 181; },
  ]) {
    const invalid = structuredClone(puzzle);
    change(invalid);
    assert.throws(() => validateMiddleWordPuzzle(invalid), /Invalid Middle Word puzzle/);
  }
});

test('normalization and binary search use exact dictionary words', () => {
  assert.equal(normalizeMiddleWordGuess('  BaNaNa '), 'banana');
  assert.equal(findWordIndex(puzzle.words, 'CAT'), 3);
  assert.equal(findWordIndex(puzzle.words, 'carrot'), -1);
});

test('accepted misses narrow the correct side and a hit completes the game', () => {
  let state = middleWordReducer(createMiddleWordState(puzzle), { type: 'START' }, puzzle);
  state = middleWordReducer(state, { type: 'GUESS', guess: 'apple' }, puzzle);
  assert.deepEqual(state.guesses[0], { word: 'apple', index: 1, direction: 'before', distance: 1 });
  assert.equal(getMiddleWordBounds(state, puzzle).lower, 'apple');
  state = middleWordReducer(state, { type: 'GUESS', guess: 'cat' }, puzzle);
  assert.equal(getMiddleWordBounds(state, puzzle).upper, 'cat');
  state = middleWordReducer(state, { type: 'GUESS', guess: 'BANANA', completedAt: '2026-12-13T18:00:00.000Z' }, puzzle);
  assert.equal(state.gameComplete, true);
  assert.equal(state.won, true);
  assert.equal(state.guesses.length, 3);
  assert.equal(state.completedAt, '2026-12-13T18:00:00.000Z');
});

test('invalid, duplicate, and out-of-window guesses do not consume a turn', () => {
  let state = middleWordReducer(createMiddleWordState(puzzle), { type: 'START' }, puzzle);
  for (const guess of ['', 'two words', 'carrot', 'ant']) {
    const next = middleWordReducer(state, { type: 'GUESS', guess }, puzzle);
    assert.equal(next.guesses.length, 0);
    assert.notEqual(next.feedback, '');
    state = next;
  }
  state = middleWordReducer(state, { type: 'GUESS', guess: 'apple' }, puzzle);
  const duplicate = middleWordReducer(state, { type: 'GUESS', guess: 'apple' }, puzzle);
  const outside = middleWordReducer(state, { type: 'GUESS', guess: 'ant' }, puzzle);
  assert.equal(duplicate.guesses.length, 1);
  assert.equal(outside.guesses.length, 1);
});

test('the tenth accepted miss reveals the answer as a loss', () => {
  const words = Array.from({ length: 21 }, (_, index) => `w${String.fromCharCode(97 + index)}`);
  const wide = { ...puzzle, words, lower: words[0], upper: words.at(-1), target: words[10], targetIndex: 10, dictionary: { ...puzzle.dictionary, totalWords: words.length, range: 10 } };
  let state = middleWordReducer(createMiddleWordState(wide), { type: 'START' }, wide);
  for (const index of [1, 2, 3, 4, 5, 6, 7, 8, 9, 11]) {
    state = middleWordReducer(state, { type: 'GUESS', guess: words[index] }, wide);
  }
  assert.equal(state.guesses.length, 10);
  assert.equal(state.gameComplete, true);
  assert.equal(state.won, false);
});

test('saved word progress reconstructs canonical bounds and rejects tampering', () => {
  let state = middleWordReducer(createMiddleWordState(puzzle), { type: 'START' }, puzzle);
  state = middleWordReducer(state, { type: 'GUESS', guess: 'apple' }, puzzle);
  assert.equal(saveMiddleWordGame(state), true);
  assert.deepEqual(loadMiddleWordGame(puzzle), state);
  localStorage.setItem(MIDDLE_WORD_STATE_KEY, JSON.stringify({ puzzleDate: puzzle.date, gameStarted: true, guesses: ['notlisted'] }));
  assert.deepEqual(loadMiddleWordGame(puzzle), createMiddleWordState(puzzle));
  assert.deepEqual(restoreMiddleWordState({ puzzleDate: '2026-12-12', gameStarted: true, guesses: [] }, puzzle), createMiddleWordState(puzzle));
  assert.equal(clearMiddleWordGame(), true);
  assert.equal(localStorage.getItem(MIDDLE_WORD_STATE_KEY), null);
});

test('blocked browser storage remains nonfatal', () => {
  globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  assert.deepEqual(loadMiddleWordGame(puzzle), createMiddleWordState(puzzle));
  assert.equal(saveMiddleWordGame({ ...createMiddleWordState(puzzle), gameStarted: true }), false);
  assert.equal(clearMiddleWordGame(), false);
});
