import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import {
  clearCrosswordGame, crosswordProgress, emptyCrosswordValues, entryCells,
  formatCrosswordTime, loadCrosswordGame, newCrosswordGame, restoreCrosswordGame,
  saveCrosswordGame, setCrosswordLetter, validateCrosswordPuzzle,
} from '../src/utils/crossword.js';
import { routeFromHash, titleForRoute } from '../src/utils/routes.js';

const puzzle = JSON.parse(readFileSync(new URL('../public/data/crossword.json', import.meta.url), 'utf8'));

beforeEach(() => {
  const data = new Map();
  globalThis.localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
});

test('shipped crossword is valid and all Across and Down entries map onto its grid', () => {
  assert.deepEqual(validateCrosswordPuzzle(structuredClone(puzzle)), puzzle);
  assert.deepEqual(entryCells(puzzle.across[0]), [
    { row: 0, column: 1 }, { row: 0, column: 2 },
    { row: 0, column: 3 }, { row: 0, column: 4 },
  ]);
  assert.equal(puzzle.grid.map((row) => [...row].filter((cell) => cell !== '#').length).reduce((a, b) => a + b), 21);
});

test('crossword validation rejects damaged geometry and answer coordinates', () => {
  const badRow = structuredClone(puzzle);
  badRow.grid[0] = '#SHA';
  assert.throws(() => validateCrosswordPuzzle(badRow), /Invalid crossword puzzle/);
  const badEntry = structuredClone(puzzle);
  badEntry.down[0].answer = 'WRONG';
  assert.throws(() => validateCrosswordPuzzle(badEntry), /does not match the grid/);
});

test('crossword progress, restoration, saving, and reset use the dated puzzle', () => {
  const empty = emptyCrosswordValues(puzzle);
  assert.deepEqual(crosswordProgress(puzzle, empty), { filled: 0, total: 21, incorrect: 0, solved: false });
  const solved = puzzle.grid.map((row) => [...row].map((cell) => cell === '#' ? '#' : cell));
  assert.deepEqual(crosswordProgress(puzzle, solved), { filled: 21, total: 21, incorrect: 0, solved: true });
  const legacy = { values: solved, startedAt: null, completedAt: null };
  assert.deepEqual(restoreCrosswordGame({ date: puzzle.date, values: solved }, puzzle), legacy);
  assert.deepEqual(restoreCrosswordGame({ date: '2026-12-15', values: solved }, puzzle), newCrosswordGame(puzzle));
  const timed = { values: solved, startedAt: 10_000, completedAt: 80_300 };
  assert.equal(saveCrosswordGame(puzzle, timed), true);
  assert.deepEqual(loadCrosswordGame(puzzle), timed);
  assert.equal(clearCrosswordGame(puzzle), true);
  assert.deepEqual(loadCrosswordGame(puzzle), newCrosswordGame(puzzle));
  assert.equal(formatCrosswordTime(timed.startedAt, timed.completedAt), '01:10');
});

test('a filled square is replaced and solving freezes the time of the final edit', () => {
  const [cell] = entryCells(puzzle.across[0]);
  const { row, column } = cell;
  const empty = newCrosswordGame(puzzle);
  assert.strictEqual(setCrosswordLetter(puzzle, empty, row, column, 'X', 12_000), empty);
  const values = puzzle.grid.map((line) => [...line]);
  const answer = values[row][column];
  values[row][column] = '';
  const started = { ...empty, values, startedAt: 10_000 };
  const mistake = setCrosswordLetter(puzzle, started, row, column, 'X', 12_000);
  assert.equal(mistake.values[row][column], 'X');
  assert.equal(mistake.completedAt, null);
  const solved = setCrosswordLetter(puzzle, mistake, row, column, answer, 13_200);
  assert.equal(solved.values[row][column], answer);
  assert.equal(solved.completedAt, 13_200);
  assert.strictEqual(setCrosswordLetter(puzzle, solved, row, column, '', 14_000), solved);
  assert.deepEqual(restoreCrosswordGame({ date: puzzle.date, ...mistake, completedAt: 12_000 }, puzzle, 14_000), mistake);
});

test('crossword route is bookmarkable and has its own title', () => {
  assert.equal(routeFromHash('#/crossword'), 'crossword');
  assert.equal(titleForRoute('crossword'), 'Crossword — Third Time');
});
