import { validateCrosswordPuzzle } from '../utils/crossword.js';

export async function loadCrosswordPuzzle({ signal } = {}) {
  let response;
  try {
    response = await fetch(`${import.meta.env.BASE_URL}data/crossword.json`, {
      signal, cache: 'no-cache',
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('The crossword could not be downloaded. Check your connection and try again.');
  }
  if (!response.ok) throw new Error(`The crossword could not be loaded (HTTP ${response.status}).`);
  try {
    return validateCrosswordPuzzle(await response.json());
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('The crossword file is not valid JSON.');
    throw error;
  }
}
