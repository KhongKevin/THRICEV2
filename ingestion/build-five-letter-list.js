import { writeFile } from 'node:fs/promises';

// Same MIT-licensed snapshot as Middle Word. The deployed notice lives beside the data.
const commit = '46e6215d0f90356afe9c8ba4be347e7e98cb425c';
const url = `https://raw.githubusercontent.com/wordnik/wordlist/${commit}/wordlist-20210729.txt`;
const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
if (!response.ok) throw new Error(`Wordnik list returned HTTP ${response.status}.`);

const words = (await response.text()).split(/\r?\n/)
  .filter((line) => line.trim())
  .map((line) => JSON.parse(line))
  .filter((word) => typeof word === 'string' && /^[a-z]{5}$/.test(word));
if (words.length < 10_000 || words.some((word, index) => index > 0 && word <= words[index - 1])) {
  throw new Error('Expected a sorted list of unique five-letter words.');
}

await writeFile(new URL('../public/data/five-letter-words.txt', import.meta.url), `${words.join('\n')}\n`);
console.log(`Wrote ${words.length.toLocaleString('en-US')} five-letter guesses.`);
