export const MIDDLE_WORD_MAX_GUESSES = 10;

const isWord = (value) => typeof value === 'string' && /^[a-z]+$/.test(value);
const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const isHttpsUrl = (value) => {
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
};

export function normalizeMiddleWordGuess(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function findWordIndex(words, value) {
  const word = normalizeMiddleWordGuess(value);
  let low = 0;
  let high = words.length - 1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (words[middle] === word) return middle;
    if (words[middle] < word) low = middle + 1;
    else high = middle - 1;
  }
  return -1;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateMiddleWordPuzzle(puzzle) {
  const fail = (message) => { throw new Error(`Invalid Middle Word puzzle: ${message}`); };
  if (!puzzle || typeof puzzle !== 'object' || Array.isArray(puzzle)) fail('expected a JSON object.');
  if (!validDate(puzzle.date)) fail('date must be a real YYYY-MM-DD date.');
  if (typeof puzzle.title !== 'string' || !puzzle.title.trim()) fail('title is required.');
  if (!isWord(puzzle.target)) fail('target must contain lowercase ASCII letters only.');
  if (!Array.isArray(puzzle.words)) fail('words must be an array.');
  if (!puzzle.dictionary || typeof puzzle.dictionary !== 'object') fail('dictionary metadata is required.');
  const range = puzzle.dictionary.range;
  if (!Number.isInteger(range) || range < 1) fail('dictionary range must be a positive integer.');
  if (!hasText(puzzle.dictionary.name) || puzzle.dictionary.license !== 'MIT') fail('dictionary name and MIT license metadata are required.');
  if (!isHttpsUrl(puzzle.dictionary.url) || !isHttpsUrl(puzzle.dictionary.fileUrl)) fail('dictionary URLs must use HTTPS.');
  if (typeof puzzle.dictionary.commit !== 'string' || !/^[0-9a-f]{40}$/.test(puzzle.dictionary.commit)) fail('dictionary commit must be a full SHA.');
  if (!Number.isInteger(puzzle.dictionary.totalWords) || puzzle.dictionary.totalWords < range * 2 + 1) fail('dictionary totalWords is invalid.');
  if (puzzle.words.length !== range * 2 + 1) fail(`words must contain exactly ${range * 2 + 1} entries.`);
  if (puzzle.targetIndex !== range) fail('targetIndex must equal the dictionary range.');
  let previous = '';
  puzzle.words.forEach((word, index) => {
    if (!isWord(word)) fail(`word ${index + 1} must contain lowercase ASCII letters only.`);
    if (index > 0 && word <= previous) fail('words must be strictly alphabetized and unique.');
    previous = word;
  });
  if (puzzle.words[puzzle.targetIndex] !== puzzle.target) fail('target does not match targetIndex.');
  if (puzzle.lower !== puzzle.words[0] || puzzle.upper !== puzzle.words.at(-1)) {
    fail('lower and upper must match the word-list boundaries.');
  }
  if (!puzzle.source || typeof puzzle.source !== 'object' || !hasText(puzzle.source.name)) fail('source metadata is required.');
  if (!isHttpsUrl(puzzle.source.url) || !isHttpsUrl(puzzle.source.assetUrl)) fail('source URLs must use HTTPS.');
  const sourceLaunch = Date.parse('2026-06-15T00:00:00Z');
  const expectedSourceDay = Math.max(1, Math.floor((Date.parse(`${puzzle.date}T00:00:00Z`) - sourceLaunch) / 86_400_000) + 1);
  if (puzzle.source.sourceDay !== expectedSourceDay) fail('sourceDay does not match the puzzle date.');
  if (!Number.isInteger(puzzle.source.sourceIndex) || puzzle.source.sourceIndex < 0) fail('sourceIndex must be nonnegative.');
  if (typeof puzzle.source.retrievedAt !== 'string' || Number.isNaN(Date.parse(puzzle.source.retrievedAt))) fail('retrievedAt must be a timestamp.');
  return puzzle;
}

export function createMiddleWordState(puzzle) {
  return {
    puzzleDate: puzzle.date,
    gameStarted: false,
    gameComplete: false,
    won: false,
    guesses: [],
    feedback: '',
    completedAt: null,
  };
}

export function getMiddleWordBounds(state, puzzle) {
  let lowerIndex = 0;
  let upperIndex = puzzle.words.length - 1;
  for (const guess of state.guesses) {
    if (guess.index < puzzle.targetIndex && guess.index > lowerIndex) lowerIndex = guess.index;
    if (guess.index > puzzle.targetIndex && guess.index < upperIndex) upperIndex = guess.index;
  }
  return {
    lowerIndex,
    upperIndex,
    lower: puzzle.words[lowerIndex],
    upper: puzzle.words[upperIndex],
  };
}

export function middleWordReducer(state, action, puzzle) {
  if (action.type === 'START') return state.gameStarted ? state : { ...state, gameStarted: true };
  if (action.type === 'RESTART') return createMiddleWordState(puzzle);
  if (action.type !== 'GUESS' || !state.gameStarted || state.gameComplete) return state;

  const word = normalizeMiddleWordGuess(action.guess);
  if (!word) return { ...state, feedback: 'Enter a word before guessing.' };
  if (!/^[a-z]+$/.test(word)) return { ...state, feedback: 'Use one word with letters only.' };
  if (state.guesses.some((guess) => guess.word === word)) {
    return { ...state, feedback: `You already tried “${word}.”` };
  }

  const index = findWordIndex(puzzle.words, word);
  if (index < 0) return { ...state, feedback: 'That word is not in today’s dictionary window.' };
  const { lowerIndex, upperIndex } = getMiddleWordBounds(state, puzzle);
  if (index <= lowerIndex || index >= upperIndex) {
    return { ...state, feedback: `Your guess must fall after “${puzzle.words[lowerIndex]}” and before “${puzzle.words[upperIndex]}.”` };
  }

  const distance = Math.abs(index - puzzle.targetIndex);
  const direction = distance === 0 ? 'hit' : index < puzzle.targetIndex ? 'before' : 'after';
  const guesses = [...state.guesses, { word, index, direction, distance }];
  const won = direction === 'hit';
  const gameComplete = won || guesses.length === MIDDLE_WORD_MAX_GUESSES;
  let feedback;
  if (won) feedback = `That’s it — ${word} is the middle word.`;
  else if (gameComplete) feedback = `The middle word was ${puzzle.target}.`;
  else feedback = `${word} comes ${direction} the middle word — ${distance.toLocaleString('en-US')} ${distance === 1 ? 'word' : 'words'} away.`;
  return {
    ...state,
    guesses,
    won,
    gameComplete,
    feedback,
    completedAt: gameComplete ? (action.completedAt || new Date().toISOString()) : null,
  };
}

export function restoreMiddleWordState(saved, puzzle) {
  const initial = createMiddleWordState(puzzle);
  if (!saved || typeof saved !== 'object' || saved.puzzleDate !== puzzle.date || saved.gameStarted !== true
      || !Array.isArray(saved.guesses) || saved.guesses.length > MIDDLE_WORD_MAX_GUESSES) return initial;
  let state = middleWordReducer(initial, { type: 'START' }, puzzle);
  for (const value of saved.guesses) {
    if (typeof value !== 'string' || state.gameComplete) return initial;
    const next = middleWordReducer(state, { type: 'GUESS', guess: value, completedAt: saved.completedAt }, puzzle);
    if (next.guesses.length !== state.guesses.length + 1) return initial;
    state = next;
  }
  if (state.gameComplete && typeof saved.completedAt === 'string') state = { ...state, completedAt: saved.completedAt };
  return state;
}
