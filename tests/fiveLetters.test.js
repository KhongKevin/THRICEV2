import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ANSWERS, clearFiveLettersGame, dailyPuzzle, editFiveLetterDraft, fiveLetterFeedback,
  GUESS_LIMIT, readFiveLettersSave, restoreGuesses, SAVE_KEY, scoreGuess } from '../src/utils/fiveLetters.js';
import { routeFromHash, titleForRoute } from '../src/utils/routes.js';

test('duplicate letters consume only the answer occurrences left after exact matches', () => {
  assert.deepEqual(scoreGuess('allee', 'apple'), ['exact', 'present', 'absent', 'absent', 'exact']);
  assert.deepEqual(scoreGuess('sassy', 'class'), ['present', 'present', 'absent', 'exact', 'absent']);
});

test('the keyboard keeps the strongest status across duplicates and later guesses', () => {
  const { rows, keyboardMarks } = fiveLetterFeedback(['allee', 'ample', 'cello'], 'apple');
  assert.deepEqual(rows[0].marks, ['exact', 'present', 'absent', 'absent', 'exact']);
  assert.equal(keyboardMarks.a, 'exact');
  assert.equal(keyboardMarks.l, 'exact');
  assert.equal(keyboardMarks.p, 'exact');
  assert.equal(keyboardMarks.e, 'exact');
  assert.equal(keyboardMarks.c, 'absent');
});

test('Central midnight selects the next puzzle, with no repeats across a rotation', () => {
  const before = dailyPuzzle(new Date('2026-12-15T05:59:59Z'));
  const after = dailyPuzzle(new Date('2026-12-15T06:00:00Z'));
  assert.equal(before.date, '2026-12-14');
  assert.equal(after.date, '2026-12-15');
  assert.notEqual(before.answer, after.answer);
  const rotation = new Set(ANSWERS.map((_, index) => dailyPuzzle(new Date(Date.UTC(2026, 11, 14 + index, 12))).answer));
  assert.equal(rotation.size, ANSWERS.length);
});

test('the shipped dictionary contains all scheduled answers', () => {
  const words = readFileSync(new URL('../public/data/five-letter-words.txt', import.meta.url), 'utf8').trim().split(/\s+/);
  const dictionary = new Set(words);
  assert.equal(dictionary.size, words.length);
  assert.ok(words.length > 10_000);
  assert.ok(words.every((word) => /^[a-z]{5}$/.test(word)));
  assert.ok(ANSWERS.every((answer) => dictionary.has(answer)));
});

test('saved progress restores for the same date and filters impossible games', () => {
  const puzzle = { date: '2026-12-14', answer: 'apple' };
  const dictionary = new Set(['apple', 'allee', 'amber', 'braid', 'frost', 'orbit', 'linen']);
  const restore = (guesses) => restoreGuesses({ date: puzzle.date, guesses }, puzzle, dictionary);
  const loss = [...dictionary].filter((word) => word !== puzzle.answer);
  assert.equal(loss.length, GUESS_LIMIT);
  assert.deepEqual(restore(loss), loss);
  assert.deepEqual(restore(['allee', 'apple']), ['allee', 'apple']);
  assert.deepEqual(restore(['apple', 'amber']), []);
  assert.deepEqual(restore(['allee', 'allee']), []);
  assert.deepEqual(restore(['zzzzz']), []);
  assert.deepEqual(restoreGuesses({ date: '2026-12-13', guesses: ['amber'] }, puzzle, dictionary), []);
});

test('Five Letters has a shareable route and its own browser title', () => {
  assert.equal(routeFromHash('#/five-letters'), 'five-letters');
  assert.equal(titleForRoute('five-letters'), "Five Letters — 3 o'Clock");
});

test('tile typing accepts letters, ignores overflow, and deletes the last tile', () => {
  assert.equal([...'ApPlEx'].reduce(editFiveLetterDraft, ''), 'apple');
  assert.equal(editFiveLetterDraft('apple', 'Backspace'), 'appl');
  assert.equal(editFiveLetterDraft('', 'Backspace'), '');
  assert.equal(editFiveLetterDraft('appl', '1'), 'appl');
});

test('pre-rename Five Letters progress moves to the new key', () => {
  const previousKey = 'third-time:five-letters:v1';
  const saved = { date: '2026-12-14', guesses: ['apple'] };
  const data = new Map([[previousKey, JSON.stringify(saved)]]);
  globalThis.localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
  assert.deepEqual(readFiveLettersSave(), saved);
  assert.equal(data.has(previousKey), false);
  assert.equal(data.get(SAVE_KEY), JSON.stringify(saved));
});

test('Five Letters reset clears its saved attempt', () => {
  const data = new Map([[SAVE_KEY, '{"guesses":["apple"]}'], ['unrelated', 'keep']]);
  globalThis.localStorage = {
    removeItem: (key) => data.delete(key),
  };
  assert.equal(clearFiveLettersGame(), true);
  assert.equal(data.has(SAVE_KEY), false);
  assert.equal(data.get('unrelated'), 'keep');
});
