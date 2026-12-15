import { useEffect, useState } from 'react';
import { loadMiddleWordPuzzle } from '../services/middleWordService.js';
import MiddleWordGame from './MiddleWordGame.jsx';
import Icon from './Icon.jsx';

function formatDate(date) {
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
}

export default function MiddleWordPage() {
  const [puzzle, setPuzzle] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    loadMiddleWordPuzzle({ signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setPuzzle(data);
    }).catch((reason) => {
      if (!controller.signal.aborted) setError(reason.message);
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <>
      <div className="edition-line"><span>DAILY MIDDLE WORD</span><span className="edition-rule" />{puzzle ? <time dateTime={puzzle.date}>{formatDate(puzzle.date)}</time> : <span>TEN GUESSES. ONE HIDDEN WORD.</span>}</div>
      {error ? <section className="paper error-card" role="alert"><span className="eyebrow">THE WORDS GOT TANGLED</span><h1>Unable to load today’s word.</h1><p>{error}</p><button className="button button-primary" onClick={() => setAttempt((value) => value + 1)}>Retry<Icon name="restart" /></button></section> : puzzle ? <MiddleWordGame key={puzzle.date} puzzle={puzzle} /> : <section className="paper loading-card" role="status"><span className="loading-dots" aria-hidden="true"><i /><i /><i /></span><p>Putting the dictionary in order…</p></section>}
    </>
  );
}
