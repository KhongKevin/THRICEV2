import { levenshteinDistance, normalizeAnswer } from './answerMatcher.js';
import { BRAND_NAME } from './brand.js';
import { clearRenamedSave, readRenamedSave } from './renamedStorage.js';

export const ANSWER_COUNT = 10;
export const MISS_LIMIT = 5;
export const MAX_GUESS_LENGTH = 120;

const guessKey = (value) => normalizeAnswer(value).replace(/\s/g, '');

const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const isIsoDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
};

export function validateDailyTensPuzzle(puzzle) {
  const fail = (message) => { throw new Error(`Invalid Daily Tens puzzle: ${message}`); };
  if (!puzzle || typeof puzzle !== 'object' || Array.isArray(puzzle)) fail('expected an object.');
  const { date, id, title, metric, source, answers, possibleAnswers } = puzzle;
  if (!isIsoDate(date)) fail('date must be a real YYYY-MM-DD value.');
  if (!Number.isInteger(id) || id < 1) fail('id must be a positive integer.');
  if (!hasText(title) || !hasText(metric)) fail('title and metric are required.');
  if (!Array.isArray(answers) || answers.length !== ANSWER_COUNT) fail('exactly ten ranked answers are required.');

  const names = new Set();
  for (const entry of answers) {
    if (!Array.isArray(entry) || !entry.length) fail('each answer needs a canonical name.');
    for (const name of entry) {
      if (!hasText(name) || name.length > MAX_GUESS_LENGTH) fail('an answer or alias is invalid.');
      const key = guessKey(name);
      if (!key || names.has(key)) fail(`answer or alias is repeated: ${name}.`);
      names.add(key);
    }
  }

  if (possibleAnswers !== undefined) {
    if (!Array.isArray(possibleAnswers) || possibleAnswers.length < ANSWER_COUNT
        || possibleAnswers.length > 20_000) fail('category list size is invalid.');
    if (possibleAnswers.some((name) => !hasText(name) || name.length > MAX_GUESS_LENGTH || !guessKey(name))) {
      fail('a category entry is invalid.');
    }
    const keys = new Set(possibleAnswers.map(guessKey));
    if (keys.size !== possibleAnswers.length) fail('category entries must be unique.');
    if (answers.some((entry) => !entry.some((name) => keys.has(guessKey(name))))) {
      fail('the category list is missing a ranked entry.');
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

export function filterDailyTensChoices(choices, query) {
  const key = guessKey(query);
  return key ? choices.filter((name) => guessKey(name).includes(key)) : choices;
}

function typoDistance(guess, candidate) {
  if (guess.length === candidate.length) {
    const mismatch = [...guess].findIndex((char, index) => char !== candidate[index]);
    if (mismatch >= 0 && guess[mismatch] === candidate[mismatch + 1]
        && guess[mismatch + 1] === candidate[mismatch]
        && guess.slice(mismatch + 2) === candidate.slice(mismatch + 2)) return 1;
  }
  return levenshteinDistance(guess, candidate);
}

function resolveGuess(puzzle, guess, allowCorrection) {
  const key = guessKey(guess);
  const choices = puzzle.possibleAnswers ?? [];
  const exact = choices.find((name) => guessKey(name) === key);
  if (exact) return exact;

  const rankedAlias = puzzle.answers.find((entry) => entry.some((name) => guessKey(name) === key));
  if (rankedAlias) return choices.find((name) => rankedAlias.some((alias) => guessKey(alias) === guessKey(name)));
  if (!allowCorrection || key.length < 4) return null;

  // Keep dates, versions and other numbered answers precise.
  const numbers = normalizeAnswer(guess).match(/\d+/g)?.join(' ') ?? '';
  let best = null;
  let bestDistance = key.length >= 8 ? 3 : 2;
  for (const name of choices) {
    const candidate = guessKey(name);
    if (candidate.length < 4 || Math.abs(candidate.length - key.length) > bestDistance) continue;
    if ((normalizeAnswer(name).match(/\d+/g)?.join(' ') ?? '') !== numbers) continue;
    const distance = typoDistance(key, candidate);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = name;
    } else if (distance === bestDistance) best = null;
  }
  return best;
}

export function submitDailyTensGuess(state, puzzle, value, allowCorrection = true) {
  const guess = value.trim();
  if (state.finished || !guessKey(guess) || guess.length > MAX_GUESS_LENGTH) return { status: 'invalid', state };
  const name = resolveGuess(puzzle, guess, allowCorrection);
  if (!name) return { status: 'unlisted', state };

  const key = guessKey(name);
  const index = puzzle.answers.findIndex((entry) => entry.some((alias) => guessKey(alias) === key));
  const hit = index !== -1;
  const corrected = guessKey(guess) !== key;
  if (state.guesses.some((previous) => guessKey(previous) === key) || (hit && state.found.includes(index))) {
    return { status: 'repeat', name, corrected, state };
  }

  const found = hit ? [...state.found, index] : state.found;
  const misses = hit ? state.misses : state.misses + 1;
  return {
    status: hit ? 'hit' : 'miss', index, name, corrected,
    state: {
      guesses: [...state.guesses, name], found, misses,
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
    const next = submitDailyTensGuess(state, puzzle, guess, false);
    if (next.status === 'unlisted' && saved.version === undefined) continue;
    if (next.state === state) return empty;
    state = next.state;
  }
  return state;
}

function saveKey(date) {
  return '3-oclock:daily-tens:v1:' + date;
}
const previousSaveKey = (date) => 'third-time:daily-tens:v1:' + date;

export function loadDailyTensGame(puzzle) {
  try {
    return restoreDailyTensGame(JSON.parse(readRenamedSave(saveKey(puzzle.date), previousSaveKey(puzzle.date))), puzzle);
  } catch {
    return newDailyTensGame();
  }
}

export function saveDailyTensGame(puzzle, state) {
  try {
    localStorage.setItem(saveKey(puzzle.date), JSON.stringify({ version: 2, id: puzzle.id, date: puzzle.date, guesses: state.guesses }));
    return true;
  } catch {
    return false;
  }
}

export function clearDailyTensGame(puzzle) {
  try {
    clearRenamedSave(saveKey(puzzle.date), previousSaveKey(puzzle.date));
    return true;
  } catch {
    return false;
  }
}

export function shareDailyTensResult(puzzle, state, url) {
  const tiles = puzzle.answers.map((_, index) => state.found.includes(index) ? '🟩' : '⬜');
  return [
    `${BRAND_NAME} Daily Tens · ${puzzle.date} · ${state.found.length}/${ANSWER_COUNT}`,
    tiles.slice(0, 5).join(''),
    tiles.slice(5).join(''),
    url,
  ].join('\n');
}
