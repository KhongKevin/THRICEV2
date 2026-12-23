export const LINK_GROUPS = 4;
export const LINK_MISTAKE_LIMIT = 4;
export const LINK_SOURCE_URL = 'https://word.tips/todays-nyt-connections-answers/';

export function validateLinkPuzzle(puzzle) {
  const fail = (message) => { throw new Error(`Invalid Link puzzle: ${message}`); };
  if (!puzzle || typeof puzzle !== 'object' || Array.isArray(puzzle)) fail('expected an object.');
  const parsed = new Date(`${puzzle.date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(puzzle.date ?? '') || Number.isNaN(parsed.valueOf())
      || parsed.toISOString().slice(0, 10) !== puzzle.date) fail('date is invalid.');
  if (!Number.isInteger(puzzle.number) || puzzle.number < 1) fail('number is invalid.');
  if (!Array.isArray(puzzle.groups) || puzzle.groups.length !== LINK_GROUPS) fail('four groups are required.');
  const seen = new Set();
  for (const group of puzzle.groups) {
    if (typeof group?.category !== 'string' || !group.category.trim() || group.category.length > 120
        || !Array.isArray(group.tiles) || group.tiles.length !== 4) fail('each group needs a category and four tiles.');
    for (const tile of group.tiles) {
      if (typeof tile !== 'string' || !tile.trim() || tile.length > 80) fail('a tile is invalid.');
      const key = tile.trim().toLocaleUpperCase('en-US');
      if (seen.has(key)) fail('tiles must be unique.');
      seen.add(key);
    }
  }
  if (puzzle.source?.url !== LINK_SOURCE_URL || puzzle.source?.name !== 'Word Tips'
      || !Number.isFinite(Date.parse(puzzle.source?.retrievedAt))) fail('source is invalid.');
  return puzzle;
}

export function shuffledLinkOrder(random = Math.random) {
  const order = Array.from({ length: 16 }, (_, index) => index);
  for (let index = order.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  return order;
}

export function newLinkGame(random) {
  return { order: shuffledLinkOrder(random), guesses: [], solved: [], mistakes: 0, finished: false };
}

export function isLinkOneOff(guess) {
  if (!Array.isArray(guess) || guess.length !== 4) return false;
  const counts = [0, 0, 0, 0];
  for (const index of guess) {
    if (!Number.isInteger(index) || index < 0 || index > 15) return false;
    counts[Math.floor(index / 4)]++;
  }
  return counts.includes(3);
}

export function submitLinkGuess(game, selected) {
  if (game.finished || !Array.isArray(selected) || selected.length !== 4
      || new Set(selected).size !== 4 || selected.some((index) => !Number.isInteger(index) || index < 0 || index > 15
        || game.solved.includes(Math.floor(index / 4)))) return { status: 'invalid', state: game };
  const guess = [...selected].sort((a, b) => a - b);
  if (game.guesses.some((previous) => previous.every((index, position) => index === guess[position]))) {
    return { status: 'repeat', state: game };
  }
  const group = Math.floor(guess[0] / 4);
  const hit = guess.every((index) => Math.floor(index / 4) === group);
  const solved = hit ? [...game.solved, group] : game.solved;
  const mistakes = game.mistakes + Number(!hit);
  const state = {
    ...game, guesses: [...game.guesses, guess], solved, mistakes,
    finished: solved.length === LINK_GROUPS || mistakes >= LINK_MISTAKE_LIMIT,
  };
  return { status: hit ? 'hit' : 'miss', group: hit ? group : null, oneOff: !hit && isLinkOneOff(guess), state };
}

export function restoreLinkGame(saved, puzzle) {
  const fresh = newLinkGame();
  if (saved?.date !== puzzle.date || saved.number !== puzzle.number
      || !Array.isArray(saved.order) || saved.order.length !== 16
      || new Set(saved.order).size !== 16 || saved.order.some((index) => !Number.isInteger(index) || index < 0 || index > 15)
      || !Array.isArray(saved.guesses) || saved.guesses.length > 7) return fresh;
  let state = { ...fresh, order: saved.order };
  for (const guess of saved.guesses) {
    const result = submitLinkGuess(state, guess);
    if (result.state === state) return fresh;
    state = result.state;
  }
  return state;
}

const saveKey = (date) => `3-oclock:link:v1:${date}`;

export function loadLinkGame(puzzle) {
  try { return restoreLinkGame(JSON.parse(localStorage.getItem(saveKey(puzzle.date))), puzzle); }
  catch { return newLinkGame(); }
}

export function saveLinkGame(puzzle, game) {
  try {
    localStorage.setItem(saveKey(puzzle.date), JSON.stringify({ date: puzzle.date, number: puzzle.number, order: game.order, guesses: game.guesses }));
    return true;
  } catch { return false; }
}

export function clearLinkGame(puzzle) {
  try { localStorage.removeItem(saveKey(puzzle.date)); return true; }
  catch { return false; }
}
