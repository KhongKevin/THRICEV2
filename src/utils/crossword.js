export const CROSSWORD_SAVE_PREFIX = 'third-time:crossword:v1:';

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

export function restoreCrosswordGame(saved, puzzle) {
  const empty = emptyCrosswordValues(puzzle);
  if (saved?.date !== puzzle.date || !Array.isArray(saved.values)
      || saved.values.length !== puzzle.height) return empty;
  const values = saved.values.map((row, rowIndex) => {
    if (!Array.isArray(row) || row.length !== puzzle.width) return null;
    return row.map((value, column) => {
      if (puzzle.grid[rowIndex][column] === '#') return value === '#' ? '#' : null;
      return typeof value === 'string' && /^[A-Z0-9]?$/.test(value) ? value : null;
    });
  });
  return values.some((row) => !row || row.includes(null)) ? empty : values;
}

function saveKey(date) {
  return `${CROSSWORD_SAVE_PREFIX}${date}`;
}

export function loadCrosswordGame(puzzle) {
  try {
    return restoreCrosswordGame(JSON.parse(localStorage.getItem(saveKey(puzzle.date))), puzzle);
  } catch {
    return emptyCrosswordValues(puzzle);
  }
}

export function saveCrosswordGame(puzzle, values) {
  try {
    localStorage.setItem(saveKey(puzzle.date), JSON.stringify({ date: puzzle.date, values }));
    return true;
  } catch {
    return false;
  }
}

export function clearCrosswordGame(puzzle) {
  try {
    localStorage.removeItem(saveKey(puzzle.date));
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
