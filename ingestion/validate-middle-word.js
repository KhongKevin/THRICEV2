import { readFile } from 'node:fs/promises';
import { validateMiddleWordPuzzle } from '../src/utils/middleWord.js';

async function main() {
  const path = process.argv[2];
  if (!path) throw new Error('Usage: node ingestion/validate-middle-word.js path/to/middle-word.json');
  const puzzle = validateMiddleWordPuzzle(JSON.parse(await readFile(path, 'utf8')));
  console.log(`Valid Middle Word: ${puzzle.date}, ${puzzle.words.length.toLocaleString('en-US')} ordered entries.`);
}

main().catch((error) => {
  console.error(`Invalid Middle Word: ${error.message}`);
  process.exitCode = 1;
});
