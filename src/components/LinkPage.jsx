import { useEffect, useState } from 'react';
import { loadLinkPuzzle } from '../services/linkService.js';
import { clearLinkGame, isLinkOneOff, LINK_MISTAKE_LIMIT, loadLinkGame, newLinkGame, saveLinkGame, submitLinkGuess } from '../utils/link.js';
import Icon from './Icon.jsx';
import Modal from './Modal.jsx';
import './link.css';

const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const colors = ['yellow', 'green', 'blue', 'purple'];

function initialFeedback(game) {
  const oneOff = isLinkOneOff(game.guesses.at(-1));
  if (oneOff) return { message: game.finished ? 'One off! Four mistakes used.' : 'One off!', oneOff: true };
  if (game.finished) return { message: game.solved.length === 4 ? 'All four groups linked!' : 'Game over. Try again tomorrow or restart.', oneOff: false };
  return { message: 'Select four tiles to make a group.', oneOff: false };
}

export function LinkRules() {
  return <>
    <p>Find four groups of four related tiles. Tap a tile to select it; tap it again to deselect it.</p>
    <p>Select exactly four tiles and press Submit to enter a guess. Four mistakes end the game. Progress saves in this browser.</p>
  </>;
}

function LinkGame({ puzzle }) {
  const [game, setGame] = useState(() => loadLinkGame(puzzle));
  const [selected, setSelected] = useState([]);
  const [feedback, setFeedback] = useState(() => initialFeedback(game));
  const [saved, setSaved] = useState(true);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const tiles = puzzle.groups.flatMap((group) => group.tiles);
  const remaining = game.order.filter((index) => !game.solved.includes(Math.floor(index / 4)));
  const won = game.solved.length === 4;

  function toggle(index) {
    if (game.finished) return;
    setSelected((current) => current.includes(index)
      ? current.filter((item) => item !== index)
      : current.length < 4 ? [...current, index] : current);
  }

  function submit() {
    const result = submitLinkGuess(game, selected);
    if (result.status === 'invalid') return;
    if (result.status === 'repeat') {
      setFeedback({ message: 'You already tried that group. No mistake used.', oneOff: false });
      return;
    }
    setGame(result.state);
    setSaved(saveLinkGame(puzzle, result.state));
    setSelected([]);
    setFeedback(result.status === 'hit'
      ? { message: result.state.finished ? 'All four groups linked!' : `${puzzle.groups[result.group].category} — linked!`, oneOff: false }
      : result.oneOff
        ? { message: result.state.finished ? 'One off! Four mistakes used.' : 'One off!', oneOff: true }
        : { message: result.state.finished ? 'Four mistakes used. The groups are revealed below.' : `${LINK_MISTAKE_LIMIT - result.state.mistakes} mistakes left.`, oneOff: false });
  }

  function restart() {
    setSaved(clearLinkGame(puzzle));
    setGame(newLinkGame());
    setSelected([]);
    setFeedback({ message: 'Select four tiles to make a group.', oneOff: false });
    setConfirmRestart(false);
  }

  return <>
    <section className="paper link-card" aria-labelledby="link-title">
      <header className="link-heading">
        <span className="eyebrow">DAILY GROUPING PUZZLE · #{puzzle.number}</span>
        <h1 id="link-title">Link!</h1>
        <p>Find the common thread in each set of four.</p>
      </header>

      <div className="link-progress" aria-live="polite">
        <span><strong>{game.solved.length}/4</strong> groups found</span>
        <span><strong>{LINK_MISTAKE_LIMIT - game.mistakes}</strong> mistakes left</span>
      </div>

      <div className="link-board" aria-label="Link puzzle">
        {game.solved.map((groupIndex) => <div className="link-solved" data-color={colors[groupIndex]} key={groupIndex}>
          <strong>{puzzle.groups[groupIndex].category}</strong>
          <span>{puzzle.groups[groupIndex].tiles.join(' · ')}</span>
        </div>)}
        {!game.finished && <div className="link-grid">
          {remaining.map((index) => <button key={index} type="button" className="link-tile"
            aria-pressed={selected.includes(index)} onClick={() => toggle(index)}>{tiles[index]}</button>)}
        </div>}
        {game.finished && !won && puzzle.groups.map((group, index) => game.solved.includes(index) ? null
          : <div className="link-solved" data-color={colors[index]} key={index}>
            <strong>{group.category}</strong><span>{group.tiles.join(' · ')}</span>
          </div>)}
      </div>

      <p className="link-feedback" data-one-off={feedback.oneOff || undefined} role="status">{feedback.message}</p>
      {!game.finished && <div className="link-actions">
        <button type="button" className="button button-outline" disabled={selected.length === 0} onClick={() => setSelected([])}>Deselect all</button>
        <button type="button" className="button button-primary" disabled={selected.length !== 4} onClick={submit}>Submit<Icon name="arrow" /></button>
      </div>}
      <footer className="link-footer">
        <button type="button" className="text-button" onClick={() => setConfirmRestart(true)}><Icon name="restart" /> Restart Game</button>
        <p>Answers from <a href={puzzle.source.url} target="_blank" rel="noreferrer">Word Tips</a>. Independent puzzle presentation; not affiliated with The New York Times.</p>
      </footer>
      {!saved && <p className="link-save-note" role="status">This browser couldn’t save your progress.</p>}
    </section>
    {confirmRestart && <Modal title="Start Link again?" onClose={() => setConfirmRestart(false)}>
      <p>This clears today’s groups and mistakes.</p>
      <div className="modal-actions"><button className="button button-outline" autoFocus onClick={() => setConfirmRestart(false)}>Keep playing</button><button className="button button-primary" onClick={restart}>Erase & restart</button></div>
    </Modal>}
  </>;
}

export default function LinkPage() {
  const [puzzle, setPuzzle] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    loadLinkPuzzle({ signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setPuzzle(data);
    }).catch((reason) => {
      if (!controller.signal.aborted) setError(reason.message);
    });
    return () => controller.abort();
  }, [attempt]);
  return <>
    <div className="edition-line"><span>LINK!</span><span className="edition-rule" />{puzzle
      ? <time dateTime={puzzle.date}>{dateFormat.format(new Date(`${puzzle.date}T12:00:00Z`))}</time>
      : <span>FOUR GROUPS. FOUR TILES EACH.</span>}</div>
    {error ? <section className="paper error-card" role="alert"><h1>Unable to load Link.</h1><p>{error}</p><button className="button button-primary" onClick={() => { setError(''); setAttempt((value) => value + 1); }}>Retry</button></section>
      : puzzle ? <LinkGame key={`${puzzle.date}:${puzzle.number}`} puzzle={puzzle} />
        : <section className="paper loading-card" role="status"><p>Getting today’s links…</p></section>}
  </>;
}
