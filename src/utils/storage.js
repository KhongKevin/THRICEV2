import { createInitialState, isValidSavedState, legacyAttempts } from './gameState.js';
import { readRenamedSave } from './renamedStorage.js';

export const STATE_KEY = 'thriceTriviaState:v1';
export const HISTORY_KEY = 'thriceTriviaHistory:v1';

export function loadGame(quiz) {
  try {
    const saved = JSON.parse(localStorage.getItem(STATE_KEY));
    if (isValidSavedState(saved, quiz)) return { ...saved, attempts: saved.attempts ?? legacyAttempts(saved, quiz) };
    localStorage.removeItem(STATE_KEY);
  } catch {
    // Unavailable storage and malformed saves must never prevent a game.
  }
  return createInitialState(quiz);
}

export function saveGame(state) {
  try {
    if (state.gameStarted) localStorage.setItem(STATE_KEY, JSON.stringify(state));
    else localStorage.removeItem(STATE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function saveHistory(state) {
  if (!state.gameComplete) return true;
  return saveScoreHistory(HISTORY_KEY, state.quizDate, {
    score: state.score, maxScore: 15, completedAt: state.completedAt,
  });
}

export function readScoreHistory(key, previousKey) {
  try {
    const history = JSON.parse(previousKey ? readRenamedSave(key, previousKey) : localStorage.getItem(key));
    if (history && typeof history === 'object' && !Array.isArray(history)) return history;
  } catch {
    // Treat unreadable history as empty.
  }
  return {};
}

export function saveScoreHistory(key, date, result) {
  try {
    const history = { ...readScoreHistory(key), [date]: result };
    localStorage.setItem(key, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
}

export function clearToday(quizDate) {
  try {
    localStorage.removeItem(STATE_KEY);
    let history;
    try { history = JSON.parse(localStorage.getItem(HISTORY_KEY)); } catch { return true; }
    if (history && typeof history === 'object' && !Array.isArray(history)) {
      delete history[quizDate];
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    }
    return true;
  } catch {
    return false;
  }
}
