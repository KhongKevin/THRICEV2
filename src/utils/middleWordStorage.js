import { createMiddleWordState, restoreMiddleWordState } from './middleWord.js';

export const MIDDLE_WORD_STATE_KEY = 'thirdTimeMiddleWordState:v1';

export function loadMiddleWordGame(puzzle) {
  try {
    const saved = JSON.parse(localStorage.getItem(MIDDLE_WORD_STATE_KEY));
    const state = restoreMiddleWordState(saved, puzzle);
    if (!state.gameStarted) localStorage.removeItem(MIDDLE_WORD_STATE_KEY);
    return state;
  } catch {
    return createMiddleWordState(puzzle);
  }
}

export function saveMiddleWordGame(state) {
  try {
    if (!state.gameStarted) localStorage.removeItem(MIDDLE_WORD_STATE_KEY);
    else {
      localStorage.setItem(MIDDLE_WORD_STATE_KEY, JSON.stringify({
        puzzleDate: state.puzzleDate,
        gameStarted: true,
        guesses: state.guesses.map((guess) => guess.word),
        completedAt: state.completedAt,
      }));
    }
    return true;
  } catch {
    return false;
  }
}

export function clearMiddleWordGame() {
  try {
    localStorage.removeItem(MIDDLE_WORD_STATE_KEY);
    return true;
  } catch {
    return false;
  }
}
