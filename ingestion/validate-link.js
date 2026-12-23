import { readFileSync } from 'node:fs';
import { validateLinkPuzzle } from '../src/utils/link.js';

const path = process.argv[2] ?? 'public/data/link.json';
try {
  const puzzle = validateLinkPuzzle(JSON.parse(readFileSync(path, 'utf8')));
  console.log(`Valid Link puzzle #${puzzle.number} for ${puzzle.date}.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
