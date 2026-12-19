import { useEffect, useMemo, useRef, useState } from 'react';
import { loadCrosswordPuzzle } from '../services/crosswordService.js';
import {
  clearCrosswordGame, crosswordProgress, entryCells, formatCrosswordTime,
  loadCrosswordGame, newCrosswordGame, nextEmptyCrosswordCell, saveCrosswordGame, setCrosswordLetter,
} from '../utils/crossword.js';
import Icon from './Icon.jsx';
import Modal from './Modal.jsx';
import './crossword.css';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});

export function CrosswordRules() {
  return <>
    <p>Fill every white square from the Across and Down clues. Intersecting answers share their letters.</p>
    <p>Select a clue to change direction. Typing skips filled squares in that clue. To change an existing letter, select it and press Backspace first.</p>
    <p>The stopwatch starts when you press Start Game and stops when you solve the puzzle. Your grid and time save in this browser.</p>
  </>;
}

function keyFor(row, column) {
  return `${row}:${column}`;
}

function CrosswordTimer({ startedAt, completedAt }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (completedAt !== null) return;
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [completedAt]);
  return <span className="crossword-timer" role="timer">
    {completedAt === null ? 'Time ' : 'Solved in '}{formatCrosswordTime(startedAt, completedAt ?? now)}
  </span>;
}

function CrosswordGame({ puzzle }) {
  const allEntries = useMemo(() => [...puzzle.across, ...puzzle.down], [puzzle]);
  const memberships = useMemo(() => {
    const result = new Map();
    allEntries.forEach((entry) => entryCells(entry).forEach(({ row, column }) => {
      const key = keyFor(row, column);
      result.set(key, [...(result.get(key) ?? []), entry]);
    }));
    return result;
  }, [allEntries]);
  const numbers = useMemo(() => new Map(allEntries.map((entry) => [
    keyFor(entry.row, entry.column), entry.number,
  ])), [allEntries]);
  const [attempt, setAttempt] = useState(() => loadCrosswordGame(puzzle));
  const [selected, setSelected] = useState(() => ({ row: puzzle.across[0].row, column: puzzle.across[0].column }));
  const [active, setActive] = useState(puzzle.across[0]);
  const [checked, setChecked] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [saved, setSaved] = useState(true);
  const inputRefs = useRef(new Map());
  const focusDirection = useRef(null);
  const focusOnStart = useRef(false);
  const pointerWasSelected = useRef(false);
  const { values, startedAt, completedAt } = attempt;
  const progress = crosswordProgress(puzzle, values);
  const waitingToStart = startedAt === null && !progress.solved;

  useEffect(() => {
    if (attempt.startedAt !== null) setSaved(saveCrosswordGame(puzzle, attempt));
  }, [puzzle, attempt]);

  useEffect(() => {
    if (waitingToStart || !focusOnStart.current) return;
    focusOnStart.current = false;
    inputRefs.current.get(keyFor(selected.row, selected.column))?.focus();
  }, [waitingToStart, selected]);

  function focusCell(row, column, preferredDirection = active.direction) {
    if (puzzle.grid[row]?.[column] === undefined || puzzle.grid[row][column] === '#') return;
    const entries = memberships.get(keyFor(row, column)) ?? [];
    const entry = entries.find((candidate) => candidate.direction === preferredDirection) ?? entries[0];
    if (entry) setActive(entry);
    setSelected({ row, column });
    focusDirection.current = preferredDirection;
    inputRefs.current.get(keyFor(row, column))?.focus();
    focusDirection.current = null;
  }

  function selectCell(row, column) {
    const entries = memberships.get(keyFor(row, column)) ?? [];
    const sameCell = selected.row === row && selected.column === column;
    const currentIndex = entries.findIndex((entry) => entry.direction === active.direction);
    const entry = sameCell && entries.length > 1 ? entries[(currentIndex + 1) % entries.length]
      : entries.find((candidate) => candidate.direction === active.direction) ?? entries[0];
    if (entry) setActive(entry);
    setSelected({ row, column });
  }

  function enterLetter(row, column, letter) {
    if (waitingToStart || progress.solved) return;
    const target = letter ? nextEmptyCrosswordCell(active, values, row, column, true) : { row, column };
    if (!target) return;
    setChecked(false);
    const now = Date.now();
    setAttempt((previous) => setCrosswordLetter(puzzle, previous, target.row, target.column, letter, now));
    if (!letter) return;
    const next = nextEmptyCrosswordCell(active, values, target.row, target.column) ?? target;
    focusCell(next.row, next.column);
  }

  function keyDown(event, row, column) {
    const moves = {
      ArrowLeft: [0, -1, 'across'], ArrowRight: [0, 1, 'across'],
      ArrowUp: [-1, 0, 'down'], ArrowDown: [1, 0, 'down'],
    };
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (/^[a-z0-9]$/i.test(event.key)) {
      event.preventDefault();
      enterLetter(row, column, event.key.toUpperCase());
    } else if (moves[event.key]) {
      event.preventDefault();
      const [rowChange, columnChange, direction] = moves[event.key];
      let nextRow = row + rowChange;
      let nextColumn = column + columnChange;
      while (puzzle.grid[nextRow]?.[nextColumn] === '#') {
        nextRow += rowChange;
        nextColumn += columnChange;
      }
      focusCell(nextRow, nextColumn, direction);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      if (values[row][column]) enterLetter(row, column, '');
      else {
        const cells = entryCells(active);
        const index = cells.findIndex((cell) => cell.row === row && cell.column === column);
        if (index > 0) {
          const previous = cells[index - 1];
          focusCell(previous.row, previous.column);
          enterLetter(previous.row, previous.column, '');
        }
      }
    } else if (event.key === ' ') {
      event.preventDefault();
      selectCell(row, column);
    }
  }

  function restart() {
    setSaved(clearCrosswordGame(puzzle));
    setAttempt(newCrosswordGame(puzzle));
    setChecked(false);
    setActive(puzzle.across[0]);
    setSelected({ row: puzzle.across[0].row, column: puzzle.across[0].column });
    setConfirmRestart(false);
  }

  function startGame() {
    focusOnStart.current = true;
    const now = Date.now();
    setAttempt((previous) => ({ ...previous, startedAt: previous.startedAt ?? now }));
  }

  const activeKey = `${active.direction}:${active.number}`;
  return <>
    <section className="paper crossword-card" aria-labelledby="crossword-title">
      <header className="crossword-heading">
        <div><span className="eyebrow">DAILY CROSSWORD</span><h1 id="crossword-title">{puzzle.title}</h1></div>
        <div className="crossword-meta">
          <time dateTime={puzzle.date}>{dateFormat.format(new Date(`${puzzle.date}T12:00:00Z`))}</time>
          {startedAt !== null && (!progress.solved || completedAt !== null)
            && <CrosswordTimer startedAt={startedAt} completedAt={completedAt} />}
        </div>
      </header>
      <div className="crossword-play-area" data-waiting={waitingToStart || undefined}>
      <div className="crossword-layout" inert={waitingToStart} aria-hidden={waitingToStart || undefined}
        data-obscured={waitingToStart || undefined}>
        <div>
          <div className="crossword-grid" style={{ '--crossword-width': puzzle.width }} role="group" aria-label={`${puzzle.width} by ${puzzle.height} crossword grid`}>
            {puzzle.grid.flatMap((line, row) => [...line].map((answer, column) => {
              if (answer === '#') return <span className="crossword-block" key={keyFor(row, column)} aria-hidden="true" />;
              const cellKey = keyFor(row, column);
              const isSelected = selected.row === row && selected.column === column;
              const inActive = entryCells(active).some((cell) => cell.row === row && cell.column === column);
              const incorrect = checked && values[row][column] !== answer;
              return <label className="crossword-cell" data-selected={isSelected || undefined} data-active={inActive || undefined}
                data-incorrect={incorrect || undefined} key={cellKey}>
                {numbers.has(cellKey) && <span aria-hidden="true">{numbers.get(cellKey)}</span>}
                <span className="sr-only">{numbers.has(cellKey) ? `Square ${numbers.get(cellKey)}, ` : ''}row ${row + 1}, column ${column + 1}</span>
                <input ref={(node) => node ? inputRefs.current.set(cellKey, node) : inputRefs.current.delete(cellKey)}
                  value={values[row][column]} autoComplete="off" inputMode="text"
                  autoCapitalize="characters" spellCheck={false} readOnly={progress.solved}
                  aria-label={`Row ${row + 1}, column ${column + 1}`}
                  onPointerDown={() => { pointerWasSelected.current = isSelected; }}
                  onFocus={(event) => {
                    const entries = memberships.get(cellKey) ?? [];
                    const direction = focusDirection.current ?? active.direction;
                    setActive(entries.find((entry) => entry.direction === direction) ?? entries[0]);
                    setSelected({ row, column });
                    event.currentTarget.select();
                  }}
                  onClick={(event) => {
                    if (pointerWasSelected.current) selectCell(row, column);
                    pointerWasSelected.current = false;
                    event.currentTarget.select();
                  }}
                  onChange={(event) => {
                    const text = event.nativeEvent.data ?? event.currentTarget.value;
                    const letter = text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-1);
                    if (letter || !text) enterLetter(row, column, letter);
                  }}
                  onKeyDown={(event) => keyDown(event, row, column)} />
              </label>;
            }))}
          </div>
          <p className="crossword-status" role="status">
            {progress.solved ? 'Puzzle solved!' : checked && progress.incorrect
              ? `${progress.incorrect} ${progress.incorrect === 1 ? 'square needs' : 'squares need'} another look.`
              : `${progress.filled} of ${progress.total} squares filled.`}
          </p>
          <div className="crossword-actions">
            <button className="button button-primary" type="button" disabled={progress.solved || progress.filled !== progress.total} onClick={() => setChecked(true)}>Check puzzle</button>
            <button className="text-button" type="button" onClick={() => setConfirmRestart(true)}><Icon name="restart" /> Restart Game</button>
          </div>
        </div>
        <div className="crossword-clues">
          {['across', 'down'].map((direction) => <section key={direction} aria-labelledby={`${direction}-heading`}>
            <h2 id={`${direction}-heading`}>{direction}</h2>
            <ol>
              {puzzle[direction].map((entry) => <li key={`${direction}:${entry.number}`}>
                <button type="button" data-active={activeKey === `${direction}:${entry.number}` || undefined}
                  onClick={() => { setActive(entry); focusCell(entry.row, entry.column, direction); }}>
                  <strong>{entry.number}</strong><span>{entry.clue}</span>
                </button>
              </li>)}
            </ol>
          </section>)}
        </div>
      </div>
      {waitingToStart && <section className="crossword-start" aria-labelledby="crossword-start-title">
        <h2 id="crossword-start-title">Ready to solve?</h2>
        <p>The stopwatch starts when you open the puzzle.</p>
        <button className="button button-primary" type="button" onClick={startGame}>
          {progress.filled ? 'Resume Game' : 'Start Game'} <Icon name="arrow" />
        </button>
      </section>}
      </div>
      <p className="crossword-credit">Clues and answers via <a href={puzzle.source.url} target="_blank" rel="noreferrer">WordFinder</a> for The New York Times Mini. Independent reconstruction; not affiliated with either publisher.</p>
      {!saved && <p className="storage-warning" role="status">This browser couldn’t save your progress.</p>}
    </section>
    {confirmRestart && <Modal title="Start this crossword again?" onClose={() => setConfirmRestart(false)}>
      <p>This clears today’s grid and resets the stopwatch.</p>
      <div className="modal-actions"><button className="button button-outline" autoFocus onClick={() => setConfirmRestart(false)}>Keep playing</button><button className="button button-primary" onClick={restart}>Erase & restart</button></div>
    </Modal>}
  </>;
}

export default function CrosswordPage() {
  const [puzzle, setPuzzle] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    loadCrosswordPuzzle({ signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setPuzzle(data);
    }).catch((reason) => {
      if (!controller.signal.aborted) setError(reason.message);
    });
    return () => controller.abort();
  }, [attempt]);
  return <>
    <div className="edition-line"><span>CROSSWORD</span><span className="edition-rule" />{puzzle ? <time dateTime={puzzle.date}>{puzzle.width} × {puzzle.height}</time> : <span>ACROSS MEETS DOWN.</span>}</div>
    {error ? <section className="paper error-card" role="alert"><span className="eyebrow">THE WORDS DIDN’T CROSS</span><h1>Unable to load today’s crossword.</h1><p>{error}</p><button className="button button-primary" onClick={() => setAttempt((value) => value + 1)}>Retry<Icon name="restart" /></button></section>
      : puzzle ? <CrosswordGame key={puzzle.date} puzzle={puzzle} />
        : <section className="paper loading-card" role="status"><span className="loading-dots" aria-hidden="true"><i /><i /><i /></span><p>Fitting the words together…</p></section>}
  </>;
}
