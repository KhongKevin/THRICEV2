import { useEffect, useRef, useState } from 'react';
import { clearFiveLettersGame, dailyPuzzle, editFiveLetterDraft, fiveLetterFeedback,
  GUESS_LIMIT, readFiveLettersSave, restoreGuesses, SAVE_KEY, WORD_LENGTH } from '../utils/fiveLetters.js';
import Icon from './Icon.jsx';
import Modal from './Modal.jsx';
import './fiveLetters.css';

const markLabels = { exact: 'right spot', present: 'different spot', absent: 'absent' };
const markSymbols = { exact: '✓', present: '↔', absent: '−' };

export function FiveLettersRules() {
  return (
    <>
      <p>Type or tap letters to fill the tiles. Press Enter to guess and Backspace to delete the last letter. You have six guesses.</p>
      <ul className="five-legend" aria-label="Letter feedback">
        {Object.entries(markLabels).map(([mark, label]) => (
          <li key={mark}><span data-mark={mark} aria-hidden="true">{markSymbols[mark]}</span>{label}</li>
        ))}
      </ul>
    </>
  );
}

function readGuesses(puzzle, dictionary) {
  try {
    return restoreGuesses(readFiveLettersSave(), puzzle, dictionary);
  } catch {
    return [];
  }
}

function FiveLettersGame({ puzzle, dictionary }) {
  const [guesses, setGuesses] = useState(() => readGuesses(puzzle, dictionary));
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [confirmRestart, setConfirmRestart] = useState(false);
  const gameRef = useRef(null);
  const boardRef = useRef(null);
  const resultRef = useRef(null);
  const won = guesses.at(-1) === puzzle.answer;
  const finished = won || guesses.length === GUESS_LIMIT;
  const { rows, keyboardMarks } = fiveLetterFeedback(guesses, puzzle.answer);

  useEffect(() => {
    if (!guesses.length) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ date: puzzle.date, guesses }));
    } catch {
      // The game remains usable when local storage is unavailable.
    }
  }, [guesses, puzzle.date]);

  useEffect(() => {
    if (finished) resultRef.current?.focus();
  }, [finished]);

  function submit() {
    if (finished) return;
    if (draft.length !== WORD_LENGTH) setError('Enter five letters.');
    else if (!dictionary.has(draft)) setError('This word is outside the game dictionary.');
    else if (guesses.includes(draft)) setError('You already tried that word.');
    else {
      setGuesses([...guesses, draft]);
      setDraft('');
      setError('');
    }
    boardRef.current?.focus();
  }

  function pressKey(key) {
    if (editFiveLetterDraft(draft, key) === draft) return;
    setDraft((previous) => editFiveLetterDraft(previous, key));
    setError('');
  }

  useEffect(() => {
    if (finished || confirmRestart) return;
    function handleKey(event) {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey
          || document.querySelector('dialog[open]')) return;
      const target = event.target;
      if (!(target instanceof Element)
          || (target !== document.body && target.id !== 'main-content' && !gameRef.current?.contains(target))) return;
      if (event.key === 'Enter') {
        if (target.closest?.('button')) return;
        event.preventDefault();
        submit();
      } else if (event.key === 'Backspace' || /^[a-z]$/i.test(event.key)) {
        event.preventDefault();
        pressKey(event.key);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [finished, confirmRestart, draft, guesses, dictionary]);

  function tapKey(event, key) {
    pressKey(key);
    if (event.detail) boardRef.current?.focus();
  }

  function restart() {
    clearFiveLettersGame();
    setGuesses([]);
    setDraft('');
    setError('');
    setConfirmRestart(false);
  }

  return (
    <><section className="paper five-card" aria-labelledby="five-title" ref={gameRef}>
      <header className="five-heading">
        <h1 id="five-title">Five Letters</h1>
        <time dateTime={puzzle.date}>{new Date(`${puzzle.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</time>
      </header>
      <FiveLettersRules />

      <ol className="five-grid" aria-label="Guesses" ref={boardRef} tabIndex={finished ? undefined : 0}>
        {Array.from({ length: GUESS_LIMIT }, (_, rowIndex) => {
          const row = rows[rowIndex];
          const active = rowIndex === rows.length && !finished;
          return (
            <li className="five-grid-row" key={rowIndex} aria-hidden={!row && !active}>
              {Array.from({ length: WORD_LENGTH }, (_, column) => {
                const letter = row?.word[column] ?? (active ? draft[column] : undefined);
                const mark = row?.marks[column];
                return <span className="five-tile" data-mark={mark} data-active={active || undefined} key={column}>
                  <span aria-hidden="true">{letter}</span>
                  {active && <span className="sr-only">{letter?.toUpperCase() ?? 'Empty'} </span>}
                  {mark && <span className="five-mark-symbol" aria-hidden="true">{markSymbols[mark]}</span>}
                  {row && <span className="sr-only">{letter.toUpperCase()}, {markLabels[mark]}. </span>}
                </span>;
              })}
            </li>
          );
        })}
      </ol>
      <p className="five-status" role="status">
        {rows.length} of {GUESS_LIMIT} guesses used
        {rows.length > 0 && <span className="sr-only">. Latest guess: {[...rows.at(-1).word].map((letter, index) => `${letter.toUpperCase()}, ${markLabels[rows.at(-1).marks[index]]}`).join('; ')}.</span>}
      </p>

      {finished ? (
        <div className="five-result" tabIndex={-1} ref={resultRef}>
          <h2>{won ? `Solved in ${guesses.length} ${guesses.length === 1 ? 'guess' : 'guesses'}!` : 'All six guesses used'}</h2>
          <p>The word was <strong>{puzzle.answer.toUpperCase()}</strong>. A new puzzle opens at midnight Central.</p>
        </div>
      ) : (
        <>
          <p className="five-error" id="five-error" role="status">{error}</p>
          <div className="five-keyboard" role="group" aria-label="On-screen keyboard">
            {['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].map((keyboardRow, index) => (
              <div key={keyboardRow}>
                {[...keyboardRow].map((letter) => {
                  const mark = keyboardMarks[letter];
                  const label = mark ? `${letter.toUpperCase()}, ${markLabels[mark]}` : letter.toUpperCase();
                  return <button key={letter} type="button" data-mark={mark} aria-label={label} onClick={(event) => tapKey(event, letter)}>
                    {letter}{mark && <span className="five-mark-symbol" aria-hidden="true">{markSymbols[mark]}</span>}
                  </button>;
                })}
                {index === 2 && <button type="button" className="five-backspace" aria-label="Delete last letter" onClick={(event) => tapKey(event, 'Backspace')}>Delete</button>}
              </div>
            ))}
          </div>
          <button type="button" className="button button-primary five-submit" onClick={submit}>Guess</button>
        </>
      )}
      <div className="five-tools"><button className="text-button" type="button" onClick={() => setConfirmRestart(true)}><Icon name="restart" /> Restart Game</button></div>
    </section>
    {confirmRestart && <Modal title="Start Five Letters again?" onClose={() => setConfirmRestart(false)}>
      <p>This clears today’s guesses and returns an empty board.</p>
      <div className="modal-actions"><button className="button button-outline" autoFocus onClick={() => setConfirmRestart(false)}>Keep playing</button><button className="button button-primary" onClick={restart}>Erase & restart</button></div>
    </Modal>}</>
  );
}

export default function FiveLettersPage() {
  const [puzzle] = useState(() => dailyPuzzle());
  const [dictionary, setDictionary] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function loadDictionary() {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}data/five-letter-words.txt`, { signal: controller.signal });
        if (!response.ok) throw new Error('Dictionary request failed.');
        const words = new Set((await response.text()).trim().split(/\s+/));
        if (!words.has(puzzle.answer)) throw new Error('Dictionary is incomplete.');
        if (!controller.signal.aborted) setDictionary(words);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    loadDictionary();
    return () => controller.abort();
  }, [attempt, puzzle.answer]);

  if (failed) {
    return <section className="paper error-card"><h1>Five Letters</h1><p role="status">The dictionary couldn’t load.</p>
      <button className="button button-primary" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Try again</button>
    </section>;
  }
  if (!dictionary) return <section className="paper loading-card"><h1>Five Letters</h1><p role="status">Loading the dictionary…</p></section>;
  return <FiveLettersGame puzzle={puzzle} dictionary={dictionary} />;
}
