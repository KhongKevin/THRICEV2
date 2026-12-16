import { normalizeAnswer } from './answerMatcher.js';

export const ANSWER_COUNT = 10;
export const MISS_LIMIT = 5;
export const MAX_GUESS_LENGTH = 120;

const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const isIsoDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
};

export function validateDailyTensPuzzle(puzzle) {
  const fail = (message) => { throw new Error(`Invalid Daily Tens puzzle: ${message}`); };
  if (!puzzle || typeof puzzle !== 'object' || Array.isArray(puzzle)) fail('expected an object.');
  const { date, id, title, metric, source, answers } = puzzle;
  if (!isIsoDate(date)) fail('date must be a real YYYY-MM-DD value.');
  if (!Number.isInteger(id) || id < 1) fail('id must be a positive integer.');
  if (!hasText(title) || !hasText(metric)) fail('title and metric are required.');
  if (!Array.isArray(answers) || answers.length !== ANSWER_COUNT) fail('exactly ten ranked answers are required.');

  const names = new Set();
  for (const entry of answers) {
    if (!Array.isArray(entry) || !entry.length) fail('each answer needs a canonical name.');
    for (const name of entry) {
      if (!hasText(name) || name.length > MAX_GUESS_LENGTH) fail('an answer or alias is invalid.');
      const key = normalizeAnswer(name);
      if (!key || names.has(key)) fail(`answer or alias is repeated: ${name}.`);
      names.add(key);
    }
  }

  if (!hasText(source?.name) || source.name !== 'Daily Tens') fail('source name must be Daily Tens.');
  for (const [label, value] of [['source URL', source?.url], ['ranking URL', source?.rankingUrl]]) {
    if (!hasText(value) || !URL.canParse(value) || new URL(value).protocol !== 'https:') fail(`${label} must use HTTPS.`);
  }
  if (source.url !== 'https://dailytens.com/') fail('source URL is not approved.');
  if (!hasText(source.rankingName)) fail('ranking source name is required.');
  if (!hasText(source.answerType)) fail('answer type is required.');
  if (!hasText(source.retrievedAt) || !Number.isFinite(Date.parse(source.retrievedAt))) fail('retrieval time is invalid.');
  return puzzle;
}

export function newDailyTensGame() {
  return { guesses: [], found: [], misses: 0, finished: false };
}

export function submitDailyTensGuess(state, puzzle, value) {
  const guess = value.trim();
  const key = normalizeAnswer(guess);
  if (state.finished || !key || guess.length > MAX_GUESS_LENGTH) return { status: 'invalid', state };

  const index = puzzle.answers.findIndex((entry) => entry.some((name) => normalizeAnswer(name) === key));
  const hit = index !== -1;
  if (state.guesses.some((previous) => normalizeAnswer(previous) === key) || (hit && state.found.includes(index))) {
    return { status: 'repeat', state };
  }

  const found = hit ? [...state.found, index] : state.found;
  const misses = hit ? state.misses : state.misses + 1;
  return {
    status: hit ? 'hit' : 'miss', index,
    state: {
      guesses: [...state.guesses, guess], found, misses,
      finished: found.length === ANSWER_COUNT || misses === MISS_LIMIT,
    },
  };
}

export function restoreDailyTensGame(saved, puzzle) {
  const empty = newDailyTensGame();
  if (saved?.id !== puzzle.id || saved.date !== puzzle.date || !Array.isArray(saved.guesses) || saved.guesses.length > ANSWER_COUNT + MISS_LIMIT) return empty;
  let state = empty;
  for (const guess of saved.guesses) {
    if (typeof guess !== 'string') return empty;
    const next = submitDailyTensGuess(state, puzzle, guess);
    if (next.state === state) return empty;
    state = next.state;
  }
  return state;
}

function saveKey(date) {
  return `third-time:daily-tens:v1:${date}`;
}

export function loadDailyTensGame(puzzle) {
  try {
    return restoreDailyTensGame(JSON.parse(localStorage.getItem(saveKey(puzzle.date))), puzzle);
  } catch {
    return newDailyTensGame();
  }
}

export function saveDailyTensGame(puzzle, state) {
  try {
    localStorage.setItem(saveKey(puzzle.date), JSON.stringify({ id: puzzle.id, date: puzzle.date, guesses: state.guesses }));
    return true;
  } catch {
    return false;
  }
}

export function clearDailyTensGame(puzzle) {
  try {
    localStorage.removeItem(saveKey(puzzle.date));
    return true;
  } catch {
    return false;
  }
}

export function shareDailyTensResult(puzzle, state, url) {
  const tiles = puzzle.answers.map((_, index) => state.found.includes(index) ? '🟩' : '⬜');
  return [
    `Third Time Daily Tens · ${puzzle.date} · ${state.found.length}/${ANSWER_COUNT}`,
    tiles.slice(0, 5).join(''),
    tiles.slice(5).join(''),
    url,
  ].join('\n');
}
