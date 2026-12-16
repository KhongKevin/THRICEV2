import { readFile } from 'node:fs/promises';
import { validateCrosswordPuzzle } from '../src/utils/crossword.js';

const path = process.argv[2] || 'public/data/crossword.json';
try {
  validateCrosswordPuzzle(JSON.parse(await readFile(path, 'utf8')));
  console.log(`Valid crossword: ${path}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
