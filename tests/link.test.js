import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  clearLinkGame, isLinkOneOff, LINK_MISTAKE_LIMIT, newLinkGame, restoreLinkGame, saveLinkGame,
  shuffledLinkOrder, submitLinkGuess, validateLinkPuzzle,
} from '../src/utils/link.js';
import { routeFromHash, titleForRoute } from '../src/utils/routes.js';

const puzzle = JSON.parse(readFileSync(new URL('../public/data/link.json', import.meta.url), 'utf8'));

beforeEach(() => {
  const data = new Map();
  globalThis.localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
});

test('Link route and seeded puzzle validate', () => {
  assert.equal(routeFromHash('#/link'), 'link');
  assert.equal(titleForRoute('link'), "Link! — 3 o'Clock");
  assert.deepEqual(validateLinkPuzzle(puzzle), puzzle);
  const duplicate = structuredClone(puzzle);
  duplicate.groups[1].tiles[0] = duplicate.groups[0].tiles[0];
  assert.throws(() => validateLinkPuzzle(duplicate), /tiles must be unique/);
});

test('the board is a shuffled permutation of all sixteen tiles', () => {
  const order = shuffledLinkOrder(() => 0);
  assert.deepEqual([...order].sort((a, b) => a - b), Array.from({ length: 16 }, (_, index) => index));
  assert.notDeepEqual(order, Array.from({ length: 16 }, (_, index) => index));
});

test('only a submitted four tile group enters a guess and four mistakes end play', () => {
  let state = newLinkGame();
  assert.equal(LINK_MISTAKE_LIMIT, 4);
  assert.strictEqual(submitLinkGuess(state, [0, 1, 2]).state, state);
  state = submitLinkGuess(state, [0, 1, 2, 3]).state;
  assert.deepEqual(state.solved, [0]);
  assert.equal(state.mistakes, 0);
  for (const guess of [[4, 5, 8, 9], [4, 6, 8, 10], [5, 7, 9, 11], [4, 7, 8, 11]]) {
    const result = submitLinkGuess(state, guess);
    assert.equal(result.status, 'miss');
    state = result.state;
  }
  assert.equal(state.mistakes, 4);
  assert.equal(state.finished, true);
  assert.strictEqual(submitLinkGuess(state, [4, 5, 6, 7]).state, state);
});

test('a guess with three tiles from one group is one off', () => {
  assert.equal(isLinkOneOff([0, 1, 2, 4]), true);
  assert.equal(isLinkOneOff([0, 1, 4, 5]), false);
  assert.equal(isLinkOneOff([0, 1, 2, 3]), false);
  const game = newLinkGame();
  const close = submitLinkGuess(game, [0, 1, 2, 4]);
  assert.equal(close.status, 'miss');
  assert.equal(close.oneOff, true);
  assert.equal(close.state.mistakes, 1);
  assert.equal(submitLinkGuess(close.state, [0, 1, 4, 5]).oneOff, false);
});

test('repeat attempts are free and saved progress is reconstructed', () => {
  let state = submitLinkGuess(newLinkGame(), [0, 1, 2, 3]).state;
  assert.equal(submitLinkGuess(state, [3, 2, 1, 0]).status, 'invalid');
  state = submitLinkGuess(state, [4, 5, 8, 9]).state;
  assert.equal(submitLinkGuess(state, [9, 8, 5, 4]).status, 'repeat');
  assert.equal(saveLinkGame(puzzle, state), true);
  assert.deepEqual(restoreLinkGame(JSON.parse(localStorage.getItem(`3-oclock:link:v1:${puzzle.date}`)), puzzle), state);
  assert.equal(clearLinkGame(puzzle), true);
  assert.equal(localStorage.getItem(`3-oclock:link:v1:${puzzle.date}`), null);
});
