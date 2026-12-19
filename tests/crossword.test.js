import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import {
  clearCrosswordGame, crosswordProgress, emptyCrosswordValues, entryCells,
  formatCrosswordTime, loadCrosswordGame, newCrosswordGame, nextEmptyCrosswordCell, restoreCrosswordGame,
  saveCrosswordGame, setCrosswordLetter, validateCrosswordPuzzle,
} from '../src/utils/crossword.js';
import { routeFromHash, titleForRoute } from '../src/utils/routes.js';

const grid = ['#ABCDE', 'FGHIJK', 'LMNOPQ', 'RSTUVW', 'YZABCD'];
const entry = (direction, number, row, column, answer) => ({
  direction, number, row, column, answer, length: answer.length, clue: 'Synthetic fixture clue',
});
const puzzle = {
  date: '2026-01-01',
  width: 6,
  height: 5,
  grid,
  across: [
    entry('across', 1, 0, 1, 'ABCDE'),
    ...grid.slice(1).map((answer, i) => entry('across', i + 6, i + 1, 0, answer)),
  ],
  down: [
    ...['AGMSZ', 'BHNTA', 'CIOUB', 'DJPVC', 'EKQWD'].map((answer, i) => entry('down', i + 1, 0, i + 1, answer)),
    entry('down', 6, 1, 0, 'FLRY'),
  ],
  source: {
    url: 'https://wordfinder.yourdictionary.com/crosswords/new-york-times-mini-crossword/',
    name: 'WordFinder by YourDictionary',
    publisher: 'The New York Times',
    retrievedAt: '2026-01-01T12:00:00Z',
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

test('the published file passes schema validation regardless of its date or grid shape', () => {
  const published = JSON.parse(readFileSync(new URL('../public/data/crossword.json', import.meta.url), 'utf8'));
  assert.doesNotThrow(() => validateCrosswordPuzzle(published));
});

test('Across and Down entries map onto the synthetic rectangular grid', () => {
  assert.deepEqual(validateCrosswordPuzzle(structuredClone(puzzle)), puzzle);
  assert.deepEqual(entryCells(puzzle.across[0]), [
    { row: 0, column: 1 }, { row: 0, column: 2 },
    { row: 0, column: 3 }, { row: 0, column: 4 }, { row: 0, column: 5 },
  ]);
  assert.deepEqual(entryCells(puzzle.down[0]), [
    { row: 0, column: 1 }, { row: 1, column: 1 },
    { row: 2, column: 1 }, { row: 3, column: 1 }, { row: 4, column: 1 },
  ]);
});

test('crossword validation rejects damaged geometry and answer coordinates', () => {
  const badRow = structuredClone(puzzle);
  badRow.grid[0] = '#AB';
  assert.throws(() => validateCrosswordPuzzle(badRow), /Invalid crossword puzzle/);
  const badEntry = structuredClone(puzzle);
  badEntry.down[0].answer = 'WRONG';
  assert.throws(() => validateCrosswordPuzzle(badEntry), /does not match the grid/);
});

test('crossword progress, restoration, saving, and reset use the dated puzzle', () => {
  const empty = emptyCrosswordValues(puzzle);
  assert.deepEqual(crosswordProgress(puzzle, empty), { filled: 0, total: 29, incorrect: 0, solved: false });
  const solved = puzzle.grid.map((row) => [...row].map((cell) => cell === '#' ? '#' : cell));
  assert.deepEqual(crosswordProgress(puzzle, solved), { filled: 29, total: 29, incorrect: 0, solved: true });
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
  assert.equal(titleForRoute('crossword'), "Crossword — 3 o'Clock");
});

test('the cursor skips any number of filled crossings after the edited square', () => {
  const values = emptyCrosswordValues(puzzle);
  const across = puzzle.across[0];
  for (let count = 0; count <= 3; count += 1) {
    assert.deepEqual(nextEmptyCrosswordCell(across, values, 0, 1), { row: 0, column: count + 2 });
    values[0][count + 2] = 'X';
  }
  assert.equal(nextEmptyCrosswordCell(across, values, 0, 1), undefined);
  assert.equal(nextEmptyCrosswordCell(across, values, 0, 5), undefined);
  assert.equal(nextEmptyCrosswordCell(across, values, 1, 0), undefined);
});
