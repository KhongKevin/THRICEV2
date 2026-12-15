import { readFile } from 'node:fs/promises';
import { validateDailyTensPuzzle } from '../src/utils/dailyTens.js';

try {
  const path = process.argv[2];
  if (!path) throw new Error('Usage: node ingestion/validate-daily-tens.js path/to/daily-tens.json');
  const puzzle = validateDailyTensPuzzle(JSON.parse(await readFile(path, 'utf8')));
  console.log(`Valid Daily Tens: ${puzzle.date}, puzzle #${puzzle.id}, ten ranked answers.`);
} catch (error) {
  console.error(`Invalid Daily Tens: ${error.message}`);
  process.exitCode = 1;
}
