import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { dailyColor } from '../src/utils/colorPicker.js';

const destination = resolve('public/data/color-picker.json');
if (process.argv[2] === '--check') {
  const data = JSON.parse(await readFile(destination, 'utf8'));
  const expected = dailyColor(data.date);
  if (data.hex !== expected.hex || data.tone !== expected.tone || JSON.stringify(data.rgb) !== JSON.stringify(expected.rgb)
      || JSON.stringify(data.ryb) !== JSON.stringify(expected.ryb)) {
    throw new Error('Published color does not match the daily seed.');
  }
  console.log('Valid Color Picker data for ' + expected.date);
} else {
  const puzzle = dailyColor(process.argv[2]);
  const text = JSON.stringify(puzzle, null, 2) + '\n';
  const previous = await readFile(destination, 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  if (previous !== text) {
    const temporary = destination + '.' + process.pid + '.tmp';
    try {
      await writeFile(temporary, text, { flag: 'wx' });
      await rename(temporary, destination);
    } finally {
      await rm(temporary, { force: true });
    }
  }
  console.log('Color Picker is current for ' + puzzle.date);
}
