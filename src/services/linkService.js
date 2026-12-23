import { validateLinkPuzzle } from '../utils/link.js';

export async function loadLinkPuzzle({ signal } = {}) {
  let response;
  try {
    response = await fetch(`${import.meta.env.BASE_URL}data/link.json`, { signal, cache: 'no-cache' });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('The Link puzzle could not be downloaded. Check your connection and try again.');
  }
  if (!response.ok) throw new Error(`The Link puzzle could not be loaded (HTTP ${response.status}).`);
  return validateLinkPuzzle(await response.json());
}
