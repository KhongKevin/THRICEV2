import { useEffect, useRef, useState } from 'react';
import { loadDailyTensPuzzle } from '../services/dailyTensService.js';
import {
  ANSWER_COUNT, MAX_GUESS_LENGTH, MISS_LIMIT, clearDailyTensGame, loadDailyTensGame,
  filterDailyTensChoices, newDailyTensGame, saveDailyTensGame, shareDailyTensResult, submitDailyTensGuess,
} from '../utils/dailyTens.js';
import Icon from './Icon.jsx';
import Modal from './Modal.jsx';
import './dailyTens.css';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});

export function DailyTensRules() {
  return <>
    <p>Find the ten entries in today’s Daily Tens list. Guess in any order. Each hit fills its ranked spot.</p>
    <p>Only eligible guesses outside the top ten use a miss. You have five misses. Browse the possible answers to see which guesses qualify.</p>
  </>;
}

function PossibleAnswers({ choices, onClose }) {
  const [query, setQuery] = useState('');
  const matches = filterDailyTensChoices(choices, query);
  return <Modal title="Possible answers" onClose={onClose}>
    <p>Browse eligible guesses for today’s category.</p>
    <label className="sr-only" htmlFor="tens-answer-search">Filter possible answers</label>
    <input className="tens-answer-search" id="tens-answer-search" type="search"
      placeholder="Filter possible answers" value={query} maxLength={MAX_GUESS_LENGTH}
      onChange={(event) => setQuery(event.target.value)} />
    <p className="tens-answer-count" role="status">{matches.length} of {choices.length} possible answers</p>
    <ul className="tens-answer-list" aria-label="Eligible guesses" tabIndex={0}>
      {matches.map((name) => <li key={name}>{name}</li>)}
    </ul>
  </Modal>;
}

function DailyTensGame({ puzzle }) {
  const [game, setGame] = useState(() => loadDailyTensGame(puzzle));
  const [draft, setDraft] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [saved, setSaved] = useState(true);
  const [copyStatus, setCopyStatus] = useState('');
  const [showAnswers, setShowAnswers] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const inputRef = useRef(null);
  const resultRef = useRef(null);
  const foundCount = game.found.length;
  const missesLeft = MISS_LIMIT - game.misses;
  const choices = puzzle.possibleAnswers ?? [];

  useEffect(() => {
    if (game.finished) resultRef.current?.focus();
  }, [game.finished]);

  function submit(event) {
    event.preventDefault();
    const result = submitDailyTensGuess(game, puzzle, draft);
    if (result.status === 'invalid') setFeedback({ message: 'Enter a guess.' });
    else if (result.status === 'unlisted') setFeedback({ message: 'That doesn’t match an eligible entry. No miss used.' });
    else if (result.status === 'repeat') setFeedback({ message: `You already tried ${result.name}. No miss used.` });
    else {
      setGame(result.state);
      setSaved(saveDailyTensGame(puzzle, result.state));
      setDraft('');
      const correction = result.corrected ? `Matched “${draft.trim()}” to ${result.name}. ` : '';
      setFeedback(result.status === 'hit'
        ? { message: `${correction}${puzzle.answers[result.index][0]} is #${result.index + 1}.`, tone: 'hit' }
        : { message: `${correction}${result.name} is outside the top ten.`, tone: 'miss' });
    }
    inputRef.current?.focus();
  }

  function shareText() {
    const url = new URL(window.location.href);
    url.hash = '/daily-tens';
    return shareDailyTensResult(puzzle, game, url.href);
  }

  async function copyResult() {
    try {
      await navigator.clipboard.writeText(shareText());
      setCopyStatus('copied');
    } catch {
      setCopyStatus('manual');
    }
  }

  function restart() {
    setSaved(clearDailyTensGame(puzzle));
    setGame(newDailyTensGame());
    setDraft('');
    setFeedback(null);
    setCopyStatus('');
    setConfirmRestart(false);
  }

  return (
    <><section className="paper tens-card" aria-labelledby="tens-title">
      <header className="tens-heading">
        <h1 id="tens-title">{puzzle.title}</h1>
        <p>{puzzle.metric}</p>
      </header>

      {game.finished ? (
        <div className="tens-result" tabIndex={-1} ref={resultRef}>
          <h2>{foundCount === ANSWER_COUNT ? 'You found all ten!' : `${foundCount} of ${ANSWER_COUNT} found`}</h2>
          <p>{foundCount === ANSWER_COUNT ? 'The full list is yours.' : 'Five misses used. The full list is below.'}</p>
        </div>
      ) : (
        <>
          <div className="tens-progress" aria-live="polite">
            <span><strong>{foundCount}/{ANSWER_COUNT}</strong> found</span>
            <span><strong>{missesLeft}</strong> {missesLeft === 1 ? 'miss' : 'misses'} left</span>
          </div>
          <form className="answer-form tens-form" onSubmit={submit}>
            <label htmlFor="tens-guess">Your guess</label>
            <div className="tens-input-row">
              <input id="tens-guess" ref={inputRef} type="text" autoComplete="off" enterKeyHint="go"
                placeholder="Name an entry" maxLength={MAX_GUESS_LENGTH} value={draft} disabled={!choices.length}
                aria-describedby="tens-feedback" onChange={(event) => setDraft(event.target.value)} />
              <button type="submit" className="button button-primary" disabled={!choices.length}>Guess<Icon name="arrow" /></button>
            </div>
          </form>
          <p className="tens-feedback" id="tens-feedback" data-tone={feedback?.tone} role="status">
            {feedback?.message ?? (choices.length ? 'Guess in any order.' : 'The eligible answer list is unavailable. Try again after the next update.')}
          </p>
        </>
      )}

      <ol className="tens-board" aria-label="Ranked answers">
        {puzzle.answers.map(([name], index) => {
          const found = game.found.includes(index);
          return (
            <li key={name} data-reveal={found ? 'found' : game.finished ? 'missed' : undefined}>
              <span className="tens-rank" aria-label={`Rank ${index + 1}`}>{index + 1}</span>
              {found || game.finished ? <span className="tens-answer">{name}</span> : <span className="tens-blank" aria-label="Unrevealed" />}
              {found && <><Icon name="check" /><span className="sr-only">Found</span></>}
              {!found && game.finished && <span className="sr-only">Missed</span>}
            </li>
          );
        })}
      </ol>

      <div className="tens-tools">
        <button className="button button-outline" type="button" disabled={!choices.length} onClick={() => setShowAnswers(true)}><Icon name="book" /> View possible answers</button>
        <button className="text-button" type="button" onClick={() => setConfirmRestart(true)}><Icon name="restart" /> Restart Game</button>
      </div>

      {game.finished && (
        <footer className="tens-result-footer">
          <div>
            <p>Ranking source <a href={puzzle.source.rankingUrl} target="_blank" rel="noreferrer">{puzzle.source.rankingName}</a></p>
          </div>
          <button className="button button-primary" type="button" onClick={copyResult}>Copy result</button>
          {copyStatus && <p className="tens-copy-note" role="status">{copyStatus === 'copied' ? 'Result copied.' : 'Select and copy your result below.'}</p>}
          {copyStatus === 'manual' && <textarea className="tens-share-text" aria-label="Shareable result" value={shareText()} readOnly onFocus={(event) => event.currentTarget.select()} />}
        </footer>
      )}
      <p className="tens-credit">Today’s list comes from <a href={puzzle.source.url} target="_blank" rel="noreferrer">Daily Tens</a>. Independent implementation; not affiliated with Daily Tens.</p>
      {!saved && <p className="tens-save-note" role="status">This browser couldn’t save your progress.</p>}
    </section>
    {showAnswers && <PossibleAnswers choices={choices} onClose={() => setShowAnswers(false)} />}
    {confirmRestart && <Modal title="Start Daily Tens again?" onClose={() => setConfirmRestart(false)}>
      <p>This clears today’s guesses, finds, and misses.</p>
      <div className="modal-actions"><button className="button button-outline" autoFocus onClick={() => setConfirmRestart(false)}>Keep playing</button><button className="button button-primary" onClick={restart}>Erase & restart</button></div>
    </Modal>}</>
  );
}

export default function DailyTensPage() {
  const [puzzle, setPuzzle] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    loadDailyTensPuzzle({ signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setPuzzle(data);
    }).catch((reason) => {
      if (!controller.signal.aborted) setError(reason.message);
    });
    return () => controller.abort();
  }, [attempt]);

  return <>
    <div className="edition-line"><span>DAILY TENS</span><span className="edition-rule" />{puzzle ? <time dateTime={puzzle.date}>{dateFormat.format(new Date(`${puzzle.date}T12:00:00Z`))}</time> : <span>TEN ANSWERS. FIVE MISSES.</span>}</div>
    {error ? <section className="paper error-card" role="alert"><span className="eyebrow">THE LIST WENT MISSING</span><h1>Unable to load today’s Daily Tens.</h1><p>{error}</p><button className="button button-primary" onClick={() => setAttempt((value) => value + 1)}>Retry<Icon name="restart" /></button></section> : puzzle ? <DailyTensGame key={puzzle.date} puzzle={puzzle} /> : <section className="paper loading-card" role="status"><span className="loading-dots" aria-hidden="true"><i /><i /><i /></span><p>Putting today’s ten in order…</p></section>}
  </>;
}
