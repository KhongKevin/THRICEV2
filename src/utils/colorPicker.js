import { centralDate } from './centralDate.js';
import { readScoreHistory, saveScoreHistory } from './storage.js';
import { clearRenamedSave, readRenamedSave } from './renamedStorage.js';

export const COLOR_HISTORY_KEY = '3-oclock:color-history:v1';
const VIEW_KEY = '3-oclock:color-view:v1';
const PREVIOUS_HISTORY_KEY = 'thirdTimeColorHistory:v1';
const PREVIOUS_VIEW_KEY = 'thirdTimeColorView:v1';
export const DEFAULT_PIGMENTS = [0, 0, 0];
export const MAX_PIGMENT = 100;
export const MAX_TONE = 100;
export const DEFAULT_DURATION = 8;
export const COLOR_PAUSE_MS = 2_000;
const TONE_START_DATE = '2026-12-22';

export function rgbToHex(rgb) {
  return '#' + rgb.map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function hexToRgb(value) {
  const hex = value.trim().replace(/^#/, '');
  return /^[a-f0-9]{6}$/i.test(hex)
    ? [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16))
    : null;
}

function colorSeed(date) {
  const day = Date.parse(date + 'T00:00:00Z') / 86_400_000;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(day)
      || new Date(day * 86_400_000).toISOString().slice(0, 10) !== date) {
    throw new Error('Color Picker requires a valid YYYY-MM-DD date.');
  }
  // Keep this integer mixer stable so historical dates always resolve to the same color.
  let seed = Math.imul(day ^ 0x35c0a1, 0x45d9f3b);
  seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  seed ^= seed >>> 16;
  return [(seed >>> 16) & 255, (seed >>> 8) & 255, seed & 255, seed >>> 24];
}

// Palette corners in bit order. Red is bit 0, yellow bit 1, and blue bit 2.
const PIGMENT_COLORS = [
  [255, 255, 255], [255, 0, 0], [255, 255, 0], [255, 117, 0],
  [42, 77, 154], [117, 48, 133], [0, 132, 58], [48, 31, 25],
];

export function mixPigments(pigments, tone = 0) {
  const amounts = pigments.map((amount) => amount / MAX_PIGMENT);
  const weights = PIGMENT_COLORS.map((_, corner) =>
    amounts.reduce((weight, amount, index) => weight * (corner & (1 << index) ? amount : 1 - amount), 1));
  const strength = Math.abs(tone) / MAX_TONE;
  const tint = tone > 0 ? 255 : 0;
  return [0, 1, 2].map((channel) => {
    const mixed = PIGMENT_COLORS.reduce((sum, color, index) => sum + color[channel] * weights[index], 0);
    return Math.round(mixed * (1 - strength) + tint * strength);
  });
}

export function dailyColor(date = centralDate()) {
  const [red, yellow, blue, toneByte] = colorSeed(date);
  const ryb = [red, yellow, blue].map((byte) => Math.round(byte * MAX_PIGMENT / 255));
  const tone = date >= TONE_START_DATE ? Math.round(toneByte * 110 / 255) - 55 : 0;
  const rgb = mixPigments(ryb, tone);
  return { date, ryb, tone, rgb, hex: rgbToHex(rgb) };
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
    if (view?.date === date && view.palette === 'ryb' && Number.isFinite(view.deadline) && view.deadline >= 0) {
      return colorViewPhase(view.deadline, now) === 'guess' ? 0 : view.deadline;
    }
  } catch {
    // A missing or malformed view leaves the game ready to start.
  }
  return null;
}

export function saveColorView(date, deadline) {
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify({ date, deadline, palette: 'ryb' }));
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
      const originalRgb = colorSeed(date).slice(0, 3);
      const target = typeof result.target === 'string' ? hexToRgb(result.target) : originalRgb;
      if (!target) return [];
      return [{ date, target: rgbToHex(target), guess: rgbToHex(guess), score: colorAccuracy(target, guess),
        maxScore: 100, completedAt: result.completedAt }];
    } catch {
      return [];
    }
  }).sort((a, b) => b.date.localeCompare(a.date));
}

export function saveColorResult(puzzle, guess, completedAt = new Date().toISOString()) {
  const existing = loadColorHistory().find((entry) => entry.date === puzzle.date);
  if (existing) return { result: existing, saved: true };
  const result = { date: puzzle.date, target: puzzle.hex, guess: rgbToHex(guess),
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
