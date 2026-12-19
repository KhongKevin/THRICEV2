import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  MIDDLE_WORD_MAX_GUESSES,
  getMiddleWordBounds,
  middleWordReducer,
} from '../utils/middleWord.js';
import {
  clearMiddleWordGame,
  loadMiddleWordGame,
  saveMiddleWordGame,
} from '../utils/middleWordStorage.js';
import Icon from './Icon.jsx';
import Modal from './Modal.jsx';

function displayWord(word) {
  return word.toLowerCase();
}

function Distance({ value }) {
  return <span>{value.toLocaleString('en-US')} {value === 1 ? 'word' : 'words'} away</span>;
}

function Start({ puzzle, onStart }) {
  return (
    <section className="paper middle-start-card" aria-labelledby="middle-start-title">
      <span className="eyebrow"><span className="status-dot" />TODAY’S WORD WINDOW</span>
      <h1 id="middle-start-title">Find the <em>middle word.</em></h1>
      <p className="intro-copy">One familiar word is hiding inside an alphabetized window. Every valid guess closes one side of the gap.</p>
      <div className="middle-start-window" aria-label={`The answer is between ${puzzle.lower} and ${puzzle.upper}`}>
        <div><span>EARLIER</span><strong>{displayWord(puzzle.lower)}</strong></div>
        <span className="middle-window-count"><strong>{puzzle.words.length.toLocaleString('en-US')}</strong> dictionary entries</span>
        <div><span>LATER</span><strong>{displayWord(puzzle.upper)}</strong></div>
      </div>
      <button className="button button-primary start-button" onClick={onStart}><span>Play today’s word</span><Icon name="arrow" /></button>
      <p className="save-note">10 accepted guesses. Invalid words do not use a turn. Progress saves in this browser.</p>
      <div className="middle-start-foot"><span>ALPHABETICAL ORDER</span><span>10,000 WORDS IN EACH DIRECTION</span></div>
    </section>
  );
}

function GuessHistory({ guesses }) {
  if (!guesses.length) return <p className="middle-empty-history">Your accepted guesses will collect here.</p>;
  return (
    <ol className="middle-history" reversed>
      {[...guesses].reverse().map((guess, reverseIndex) => (
        <li key={guess.word}>
          <span className="middle-history-number">{guesses.length - reverseIndex}</span>
          <strong>{displayWord(guess.word)}</strong>
          <span className={`middle-direction middle-direction-${guess.direction}`}>{guess.direction === 'hit' ? 'middle' : guess.direction}</span>
          <Distance value={guess.distance} />
        </li>
      ))}
    </ol>
  );
}

function Result({ puzzle, state, onRestart }) {
  const headingRef = useRef(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <section className={`paper middle-result ${state.won ? 'is-won' : 'is-lost'}`} aria-labelledby="middle-result-title">
      <span className="result-symbol"><Icon name={state.won ? 'check' : 'book'} /></span>
      <span className="eyebrow">{state.won ? 'RIGHT IN THE MIDDLE' : 'WINDOW CLOSED'}</span>
      <h1 ref={headingRef} id="middle-result-title" tabIndex={-1}>{state.won ? 'You found it.' : 'Today’s word was…'}</h1>
      <p className="middle-answer">{displayWord(puzzle.target)}</p>
      <p className="result-copy">{state.won ? `Solved in ${state.guesses.length} ${state.guesses.length === 1 ? 'guess' : 'guesses'}.` : 'Ten good cuts, but this one stayed hidden.'}</p>
      <GuessHistory guesses={state.guesses} />
      <button className="button button-outline" onClick={onRestart}><Icon name="restart" /> Play again</button>
    </section>
  );
}

export default function MiddleWordGame({ puzzle }) {
  const [state, dispatch] = useReducer((previous, action) => middleWordReducer(previous, action, puzzle), puzzle, loadMiddleWordGame);
  const [guess, setGuess] = useState('');
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const inputRef = useRef(null);
  const bounds = useMemo(() => getMiddleWordBounds(state, puzzle), [state, puzzle]);
  const guessesLeft = MIDDLE_WORD_MAX_GUESSES - state.guesses.length;
  const remaining = Math.max(1, bounds.upperIndex - bounds.lowerIndex - 1);

  useEffect(() => setStorageAvailable(saveMiddleWordGame(state)), [state]);
  useEffect(() => {
    if (state.gameStarted && !state.gameComplete) inputRef.current?.focus();
  }, [state.gameStarted, state.gameComplete, state.guesses.length]);

  function submit(event) {
    event.preventDefault();
    const before = state.guesses.length;
    const action = { type: 'GUESS', guess, completedAt: new Date().toISOString() };
    const next = middleWordReducer(state, action, puzzle);
    dispatch(action);
    if (next.guesses.length > before) setGuess('');
  }

  function restart() {
    setStorageAvailable(clearMiddleWordGame());
    setGuess('');
    dispatch({ type: 'RESTART' });
    setConfirmRestart(false);
  }

  return (
    <>
      {!storageAvailable && <p className="storage-warning" role="status">Your browser couldn’t save progress. You can keep playing, but this attempt may be lost when you leave.</p>}
      {!state.gameStarted ? <Start puzzle={puzzle} onStart={() => dispatch({ type: 'START' })} /> : state.gameComplete ? <Result puzzle={puzzle} state={state} onRestart={() => setConfirmRestart(true)} /> : (
        <>
          <div className="middle-game-status">
            <div><span className="eyebrow">WORDS STILL BETWEEN</span><strong>{remaining.toLocaleString('en-US')}</strong></div>
            <div className="middle-guesses-left"><strong>{guessesLeft}</strong><span>{guessesLeft === 1 ? 'guess' : 'guesses'} left</span></div>
          </div>
          <span className="sr-only" role="status">{state.guesses.length} of {MIDDLE_WORD_MAX_GUESSES} guesses used.</span>
          <ol className="middle-attempt-dots" aria-hidden="true">
            {Array.from({ length: MIDDLE_WORD_MAX_GUESSES }, (_, index) => <li key={index} className={index < state.guesses.length ? 'used' : index === state.guesses.length ? 'current' : ''} />)}
          </ol>
          <section className="paper middle-game-card" aria-labelledby="middle-game-title">
            <div className="middle-card-heading"><span className="eyebrow">ALPHABETICAL WINDOW</span><span>{puzzle.words.length.toLocaleString('en-US')} word dictionary slice</span></div>
            <h1 id="middle-game-title" className="sr-only">Find today’s middle word</h1>
            <div className="middle-bound middle-bound-earlier">
              <div><span>EARLIER</span><strong>{displayWord(bounds.lower)}</strong></div>
              <Distance value={puzzle.targetIndex - bounds.lowerIndex} />
            </div>
            <div className="middle-rail" aria-hidden="true"><i /><span>?</span><i /></div>
            <div className="middle-bound middle-bound-later">
              <div><span>LATER</span><strong>{displayWord(bounds.upper)}</strong></div>
              <Distance value={bounds.upperIndex - puzzle.targetIndex} />
            </div>
            <form className="middle-form" onSubmit={submit}>
              <label htmlFor="middle-word-guess">Guess a word between them</label>
              <div className="middle-input-row">
                <input ref={inputRef} id="middle-word-guess" value={guess} onChange={(event) => setGuess(event.target.value)} autoComplete="off" autoCapitalize="none" spellCheck="false" placeholder="Type one word" aria-describedby="middle-feedback" />
                <button className="button button-primary" type="submit">Guess</button>
              </div>
            </form>
            <p id="middle-feedback" className={`middle-feedback ${state.feedback ? 'has-feedback' : ''}`} role="status" aria-live="polite">{state.feedback || 'Each accepted miss tells you which direction to go and exactly how far.'}</p>
            <div className="middle-history-wrap">
              <div className="middle-history-heading"><h2>Guess history</h2><span>Newest first</span></div>
              <GuessHistory guesses={state.guesses} />
            </div>
          </section>
          <div className="game-bottom"><span>Shorter words sort before longer words with the same beginning.</span><button className="text-button" onClick={() => setConfirmRestart(true)}><Icon name="restart" /> Restart Game</button></div>
        </>
      )}
      <p className="middle-credit">Independent game; not affiliated with PZL Games. Today’s target comes from <a href={puzzle.source.url} target="_blank" rel="noreferrer">Middle Word by PZL Games</a>. Distances use the pinned open dictionary from 3 o'Clock.</p>
      {confirmRestart && <Modal title="Start this word again?" onClose={() => setConfirmRestart(false)}><p>This clears today’s guesses and returns to the introduction.</p><div className="modal-actions"><button className="button button-outline" autoFocus onClick={() => setConfirmRestart(false)}>Keep playing</button><button className="button button-primary" onClick={restart}>Erase & restart</button></div></Modal>}
    </>
  );
}
