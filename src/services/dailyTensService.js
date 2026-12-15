import { validateDailyTensPuzzle } from '../utils/dailyTens.js';

export async function loadDailyTensPuzzle({ signal } = {}) {
  let response;
  try {
    response = await fetch(`${import.meta.env.BASE_URL}data/daily-tens.json`, {
      signal,
      cache: 'no-cache',
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('The Daily Tens puzzle could not be downloaded. Check your connection and try again.');
  }
  if (!response.ok) throw new Error(`The Daily Tens puzzle could not be loaded (HTTP ${response.status}).`);
  let puzzle;
  try {
    puzzle = await response.json();
  } catch {
    throw new Error('The Daily Tens puzzle file is not valid JSON. Please try again later.');
  }
  return validateDailyTensPuzzle(puzzle);
}
