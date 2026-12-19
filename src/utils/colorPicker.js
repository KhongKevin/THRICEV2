import { centralDate } from './centralDate.js';
import { readScoreHistory, saveScoreHistory } from './storage.js';
import { clearRenamedSave, readRenamedSave } from './renamedStorage.js';

export const COLOR_HISTORY_KEY = '3-oclock:color-history:v1';
const VIEW_KEY = '3-oclock:color-view:v1';
const PREVIOUS_HISTORY_KEY = 'thirdTimeColorHistory:v1';
const PREVIOUS_VIEW_KEY = 'thirdTimeColorView:v1';
export const DEFAULT_GUESS = [128, 128, 128];
export const DEFAULT_DURATION = 8;
export const COLOR_PAUSE_MS = 2_000;

export function rgbToHex(rgb) {
  return '#' + rgb.map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function hexToRgb(value) {
  const hex = value.trim().replace(/^#/, '');
  return /^[a-f0-9]{6}$/i.test(hex)
    ? [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16))
    : null;
}

export function dailyColor(date = centralDate()) {
  const day = Date.parse(date + 'T00:00:00Z') / 86_400_000;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(day)
      || new Date(day * 86_400_000).toISOString().slice(0, 10) !== date) {
    throw new Error('Color Picker requires a valid YYYY-MM-DD date.');
  }
  // Keep this integer mixer stable so historical dates always resolve to the same color.
  let seed = Math.imul(day ^ 0x35c0a1, 0x45d9f3b);
  seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  seed ^= seed >>> 16;
  const rgb = [(seed >>> 16) & 255, (seed >>> 8) & 255, seed & 255];
  return { date, rgb, hex: rgbToHex(rgb) };
}

export function colorAccuracy(target, guess) {
  const distance = Math.hypot(...target.map((channel, index) => channel - guess[index]));
  return Math.round(100 * (1 - distance / Math.hypot(255, 255, 255)));
}

export function colorViewPhase(deadline, now) {
  if (deadline === null) return 'start';
  if (deadline > now) return 'view';
  if (deadline > 0 && deadline + COLOR_PAUSE_MS > now) return 'pause';
  return 'guess';
}

export function loadColorView(date, now = Date.now()) {
  try {
    const view = JSON.parse(readRenamedSave(VIEW_KEY, PREVIOUS_VIEW_KEY));
    if (view?.date === date && Number.isFinite(view.deadline) && view.deadline >= 0) {
      return colorViewPhase(view.deadline, now) === 'guess' ? 0 : view.deadline;
    }
  } catch {
    // A missing or malformed view leaves the game ready to start.
  }
  return null;
}

export function saveColorView(date, deadline) {
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify({ date, deadline }));
    return true;
  } catch {
    return false;
  }
}

export function loadColorHistory() {
  const history = readScoreHistory(COLOR_HISTORY_KEY, PREVIOUS_HISTORY_KEY);
  return Object.entries(history).flatMap(([date, result]) => {
    const guess = typeof result?.guess === 'string' ? hexToRgb(result.guess) : null;
    if (!guess || !Number.isFinite(Date.parse(result.completedAt))) return [];
    try {
      return [{ date, guess: rgbToHex(guess), score: colorAccuracy(dailyColor(date).rgb, guess),
        maxScore: 100, completedAt: result.completedAt }];
    } catch {
      return [];
    }
  }).sort((a, b) => b.date.localeCompare(a.date));
}

export function saveColorResult(puzzle, guess, completedAt = new Date().toISOString()) {
  const existing = loadColorHistory().find((entry) => entry.date === puzzle.date);
  if (existing) return { result: existing, saved: true };
  const result = { date: puzzle.date, guess: rgbToHex(guess),
    score: colorAccuracy(puzzle.rgb, guess), maxScore: 100, completedAt };
  return { result, saved: saveScoreHistory(COLOR_HISTORY_KEY, puzzle.date, result) };
}

export function resetColorGame(date) {
  try {
    const view = JSON.parse(readRenamedSave(VIEW_KEY, PREVIOUS_VIEW_KEY));
    if (view?.date === date) clearRenamedSave(VIEW_KEY, PREVIOUS_VIEW_KEY);
  } catch {
    // If the view cannot be read, clearing it also handles a malformed save.
    try { clearRenamedSave(VIEW_KEY, PREVIOUS_VIEW_KEY); } catch { return false; }
  }
  try {
    const history = readScoreHistory(COLOR_HISTORY_KEY, PREVIOUS_HISTORY_KEY);
    delete history[date];
    localStorage.setItem(COLOR_HISTORY_KEY, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
}

export function colorStatistics(history) {
  if (!history.length) return { played: 0, average: 0, best: 0 };
  return {
    played: history.length,
    average: Math.round(history.reduce((sum, entry) => sum + entry.score, 0) / history.length),
    best: history.reduce((best, entry) => Math.max(best, entry.score), 0),
  };
}
