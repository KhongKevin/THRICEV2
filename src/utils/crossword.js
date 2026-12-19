import { clearRenamedSave, readRenamedSave } from './renamedStorage.js';

export const CROSSWORD_SAVE_PREFIX = '3-oclock:crossword:v1:';
const previousSaveKey = (date) => 'third-time:crossword:v1:' + date;

const isIsoDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
};

function fail(message) {
  throw new Error(`Invalid crossword puzzle: ${message}`);
}

export function entryCells(entry) {
  return Array.from({ length: entry.length }, (_, offset) => ({
    row: entry.row + (entry.direction === 'down' ? offset : 0),
    column: entry.column + (entry.direction === 'across' ? offset : 0),
  }));
}

export function nextEmptyCrosswordCell(entry, values, row, column, includeCurrent = false) {
  const cells = entryCells(entry);
  const start = cells.findIndex((cell) => cell.row === row && cell.column === column);
  if (start === -1) return undefined;
  return cells.slice(start + Number(!includeCurrent))
    .find((cell) => values[cell.row][cell.column] === '');
}

export function validateCrosswordPuzzle(puzzle) {
  if (!puzzle || typeof puzzle !== 'object' || Array.isArray(puzzle)) fail('expected an object.');
  if (!isIsoDate(puzzle.date)) fail('date must be a real YYYY-MM-DD value.');
  if (!Number.isInteger(puzzle.width) || !Number.isInteger(puzzle.height)
      || puzzle.width < 5 || puzzle.height < 5) fail('dimensions must be at least 5 by 5.');
  if (!Array.isArray(puzzle.grid) || puzzle.grid.length !== puzzle.height
      || puzzle.grid.some((row) => typeof row !== 'string' || row.length !== puzzle.width
        || !/^[#A-Z0-9]+$/.test(row))) fail('grid dimensions or cells are invalid.');

  const coverage = {
    across: Array.from({ length: puzzle.height }, () => Array(puzzle.width).fill(0)),
    down: Array.from({ length: puzzle.height }, () => Array(puzzle.width).fill(0)),
  };
  for (const direction of ['across', 'down']) {
    if (!Array.isArray(puzzle[direction]) || !puzzle[direction].length) fail(`${direction} entries are required.`);
    let previousNumber = 0;
    for (const entry of puzzle[direction]) {
      if (!entry || entry.direction !== direction || !Number.isInteger(entry.number)
          || entry.number < previousNumber || !Number.isInteger(entry.row)
          || !Number.isInteger(entry.column) || !Number.isInteger(entry.length)
          || typeof entry.clue !== 'string' || !entry.clue.trim()
          || typeof entry.answer !== 'string' || entry.answer.length !== entry.length) {
        fail(`${direction} entry metadata is invalid.`);
      }
      previousNumber = entry.number;
      const cells = entryCells(entry);
      const letters = cells.map(({ row, column }) => puzzle.grid[row]?.[column]).join('');
      if (letters !== entry.answer) fail(`${direction} entry does not match the grid.`);
      cells.forEach(({ row, column }) => { coverage[direction][row][column] += 1; });
    }
  }
  puzzle.grid.forEach((row, rowIndex) => [...row].forEach((cell, column) => {
    const expected = cell === '#' ? 0 : 1;
    if (coverage.across[rowIndex][column] !== expected || coverage.down[rowIndex][column] !== expected) {
      fail('every white square must belong to exactly one Across and one Down entry.');
    }
  }));
  if (puzzle.source?.url !== 'https://wordfinder.yourdictionary.com/crosswords/new-york-times-mini-crossword/'
      || puzzle.source?.name !== 'WordFinder by YourDictionary'
      || puzzle.source?.publisher !== 'The New York Times'
      || !Number.isFinite(Date.parse(puzzle.source?.retrievedAt))) fail('source metadata is invalid.');
  return puzzle;
}

export function emptyCrosswordValues(puzzle) {
  return puzzle.grid.map((row) => [...row].map((cell) => cell === '#' ? '#' : ''));
}

export function newCrosswordGame(puzzle) {
  return { values: emptyCrosswordValues(puzzle), startedAt: null, completedAt: null };
}

export function restoreCrosswordGame(saved, puzzle, now = Date.now()) {
  const empty = newCrosswordGame(puzzle);
  if (saved?.date !== puzzle.date || !Array.isArray(saved.values)
      || saved.values.length !== puzzle.height) return empty;
  const values = saved.values.map((row, rowIndex) => {
    if (!Array.isArray(row) || row.length !== puzzle.width) return null;
    return row.map((value, column) => {
      if (puzzle.grid[rowIndex][column] === '#') return value === '#' ? '#' : null;
      return typeof value === 'string' && /^[A-Z0-9]?$/.test(value) ? value : null;
    });
  });
  if (values.some((row) => !row || row.includes(null))) return empty;
  const startedAt = Number.isSafeInteger(saved.startedAt) && saved.startedAt > 0 && saved.startedAt <= now
    ? saved.startedAt : null;
  const solved = crosswordProgress(puzzle, values).solved;
  const completedAt = solved && startedAt !== null && Number.isSafeInteger(saved.completedAt)
    && saved.completedAt >= startedAt && saved.completedAt <= now ? saved.completedAt : null;
  return { values, startedAt, completedAt };
}

function saveKey(date) {
  return `${CROSSWORD_SAVE_PREFIX}${date}`;
}

export function loadCrosswordGame(puzzle) {
  try {
    return restoreCrosswordGame(JSON.parse(readRenamedSave(saveKey(puzzle.date), previousSaveKey(puzzle.date))), puzzle);
  } catch {
    return newCrosswordGame(puzzle);
  }
}

export function saveCrosswordGame(puzzle, attempt) {
  try {
    localStorage.setItem(saveKey(puzzle.date), JSON.stringify({ date: puzzle.date, ...attempt }));
    return true;
  } catch {
    return false;
  }
}

export function clearCrosswordGame(puzzle) {
  try {
    clearRenamedSave(saveKey(puzzle.date), previousSaveKey(puzzle.date));
    return true;
  } catch {
    return false;
  }
}

export function crosswordProgress(puzzle, values) {
  let filled = 0;
  let total = 0;
  let incorrect = 0;
  puzzle.grid.forEach((row, rowIndex) => [...row].forEach((answer, column) => {
    if (answer === '#') return;
    total += 1;
    const value = values[rowIndex][column];
    if (value) filled += 1;
    if (value && value !== answer) incorrect += 1;
  }));
  return { filled, total, incorrect, solved: filled === total && incorrect === 0 };
}

export function setCrosswordLetter(puzzle, attempt, row, column, letter, now = Date.now()) {
  if (attempt.startedAt === null || attempt.completedAt !== null
      || !/^[A-Z0-9]?$/.test(letter) || !/[A-Z0-9]/.test(puzzle.grid[row]?.[column] ?? '')) return attempt;
  const values = attempt.values.map((line, rowIndex) => rowIndex === row
    ? line.map((value, columnIndex) => columnIndex === column ? letter : value) : line);
  const completedAt = crosswordProgress(puzzle, values).solved ? Math.max(attempt.startedAt, now) : null;
  return { ...attempt, values, completedAt };
}

export function formatCrosswordTime(startedAt, end) {
  const seconds = Math.max(0, Math.floor((end - startedAt) / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map((part) => String(part).padStart(2, '0')).join(':');
}
