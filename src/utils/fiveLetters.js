import { centralDate } from './centralDate.js';
import { clearRenamedSave, readRenamedSave } from './renamedStorage.js';

export const WORD_LENGTH = 5;
export const GUESS_LIMIT = 6;
export const SAVE_KEY = '3-oclock:five-letters:v1';
const PREVIOUS_SAVE_KEY = 'third-time:five-letters:v1';

export function readFiveLettersSave() {
  return JSON.parse(readRenamedSave(SAVE_KEY, PREVIOUS_SAVE_KEY));
}

export function editFiveLetterDraft(draft, key) {
  if (key === 'Backspace') return draft.slice(0, -1);
  if (draft.length >= WORD_LENGTH || !/^[a-z]$/i.test(key)) return draft;
  return draft + key.toLowerCase();
}

// Keep this rotation stable so a date has the same answer for every player.
export const ANSWERS = `maple orbit braid frost coral peach flute cabin ivory shale
  grain amber prism spark linen cedar plume quilt slate tulip
  lemon creek acorn shore berry chalk crane cloud daisy drift
  elbow fairy field flame glass globe glove grace grape grove
  hazel honey horse house jolly juice kneel label latch layer
  light lilac lodge lotus lover mango medal melon merry motel
  mouse music noble olive otter paint panel paper pearl piano
  pilot pinch pixel plant plate plaza point porch pulse radar
  raven relay ridge rifle rival river robin rocky round royal
  ruddy scale scarf scene scent scoop shade shark sheep shelf
  shell shiny shirt skirt sleep slice smile smoke snack solar
  sound south space spice spoon spray sprig squid stack stage
  stair steam stone stove straw sugar sunny swirl table tango
  taste teach tempo thorn tiger toast token tonic torch towel
  tower trail treat trend trunk twine uncle unity urban valve
  vapor verse video viola vivid vocal wafer wagon water wheat
  wheel whisk white wider wings witch world woven wrist yacht
  yeast zebra aback adapt adult agree aisle alert algae alloy
  alone apron arced aroma asset atlas attic audio baker basil
  batch beach beast birch birth blend blind blush board boast
  bonus boost bound brain brass bread brick broad broom brush
  buddy bunch cable candy canoe carve catch chain chair charm
  chase chess chest chief cider clean clerk climb cloak clove
  coach coast comet comic couch court craft crisp cross crown
  curve dance diner disco dough draft drain dream dress drive
  eagle early earth eight empty entry equal essay exact extra
  faint fancy favor feast fence ferry fetch fiber final first
  flair flash fleet float flock floor flour focus force forge
  found frame fresh front fruit fudge gauge ghost giant given`.trim().split(/\s+/);

const launch = Date.UTC(2026, 11, 14);

export function dailyPuzzle(now = new Date()) {
  const date = centralDate(now);
  const days = Math.floor((Date.parse(`${date}T00:00:00Z`) - launch) / 86_400_000);
  // A stride coprime to the answer count visits each word once per cycle.
  const offset = days * 53;
  const index = ((offset % ANSWERS.length) + ANSWERS.length) % ANSWERS.length;
  return { date, answer: ANSWERS[index] };
}

export function scoreGuess(guess, answer) {
  const marks = Array(WORD_LENGTH).fill('absent');
  const unmatched = new Map();
  for (let i = 0; i < WORD_LENGTH; i += 1) {
    if (guess[i] === answer[i]) marks[i] = 'exact';
    else unmatched.set(answer[i], (unmatched.get(answer[i]) ?? 0) + 1);
  }
  for (let i = 0; i < WORD_LENGTH; i += 1) {
    const count = unmatched.get(guess[i]) ?? 0;
    if (marks[i] === 'exact' || count === 0) continue;
    marks[i] = 'present';
    unmatched.set(guess[i], count - 1);
  }
  return marks;
}

export function restoreGuesses(saved, puzzle, dictionary) {
  if (saved?.date !== puzzle.date || !Array.isArray(saved.guesses) || saved.guesses.length > GUESS_LIMIT) return [];
  const guesses = [];
  for (const guess of saved.guesses) {
    if (!dictionary.has(guess) || guesses.includes(guess) || guesses.at(-1) === puzzle.answer) return [];
    guesses.push(guess);
  }
  return guesses;
}

export function fiveLetterFeedback(guesses, answer) {
  const priority = { absent: 1, present: 2, exact: 3 };
  const keyboardMarks = {};
  const rows = guesses.map((word) => {
    const marks = scoreGuess(word, answer);
    [...word].forEach((letter, index) => {
      const mark = marks[index];
      if (priority[mark] > (priority[keyboardMarks[letter]] ?? 0)) keyboardMarks[letter] = mark;
    });
    return { word, marks };
  });
  return { rows, keyboardMarks };
}

export function clearFiveLettersGame() {
  try {
    clearRenamedSave(SAVE_KEY, PREVIOUS_SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
