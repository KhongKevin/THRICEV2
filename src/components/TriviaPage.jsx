import { useEffect, useState } from 'react';
import { loadTodayQuiz } from '../services/quizService.js';
import Game from './Game.jsx';
import Icon from './Icon.jsx';

function formatDate(date) {
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
}

export default function TriviaPage() {
  const [quiz, setQuiz] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    loadTodayQuiz({ signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setQuiz(data);
    }).catch((reason) => {
      if (!controller.signal.aborted) setError(reason.message);
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <>
      <div className="edition-line"><span>DAILY TRIVIA</span><span className="edition-rule" />{quiz ? <time dateTime={quiz.date}>{formatDate(quiz.date)}</time> : <span>FIVE ROUNDS. THREE CHANCES.</span>}</div>
      {error ? <section className="paper error-card" role="alert"><span className="eyebrow">A SMALL HICCUP</span><h1>Unable to load today’s quiz.</h1><p>{error}</p><button className="button button-primary" onClick={() => setAttempt((value) => value + 1)}>Retry<Icon name="restart" /></button></section> : quiz ? <Game key={quiz.date} quiz={quiz} /> : <section className="paper loading-card" role="status"><span className="loading-dots" aria-hidden="true"><i /><i /><i /></span><p>Getting your daily five ready…</p></section>}
    </>
  );
}
