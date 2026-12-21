import { useEffect, useRef, useState } from 'react';
import { centralDate } from '../utils/centralDate.js';
import {
  COLOR_PAUSE_MS, colorStatistics, colorViewPhase, dailyColor, DEFAULT_DURATION, DEFAULT_PIGMENTS,
  hexToRgb, loadColorHistory, loadColorView, MAX_PIGMENT, MAX_TONE, mixPigments, resetColorGame, rgbToHex,
  saveColorResult, saveColorView,
} from '../utils/colorPicker.js';
import Icon from './Icon.jsx';
import Modal from './Modal.jsx';
import './colorPicker.css';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const channels = ['Red', 'Yellow', 'Blue'];

export function ColorPickerRules() {
  return <>
    <p>Study the daily color, then recreate it by mixing red, yellow, and blue pigments. Use White / Black to lighten or darken the mix.</p>
    <p>Your score saves in this browser. Restart to replay today’s color and replace your score.</p>
  </>;
}

function Swatch({ label, rgb, showHex = true }) {
  const hex = rgbToHex(rgb);
  return <figure className="color-swatch">
    <div style={{ backgroundColor: hex }} aria-hidden="true" />
    <figcaption>{label}{showHex && <strong>{hex}</strong>}</figcaption>
  </figure>;
}

function GuessForm({ onGuess }) {
  const [pigments, setPigments] = useState(DEFAULT_PIGMENTS);
  const [tone, setTone] = useState(0);
  const [channelDraft, setChannelDraft] = useState(null);
  const invalidChannel = channelDraft !== null && channelDraft.invalid;
  const rgb = mixPigments(pigments, tone);
  const toneLabel = tone === 0 ? 'Neutral' : Math.abs(tone) + '% ' + (tone > 0 ? 'white' : 'black');

  function setChannel(index, value) {
    setPigments((previous) => previous.map((channel, i) => i === index ? value : channel));
  }

  function enterChannel(index, input) {
    const value = input.value;
    const valid = !input.validity.badInput && /^\d{1,3}$/.test(value) && Number(value) <= MAX_PIGMENT;
    setChannelDraft({ index, value, invalid: !valid });
    if (valid) setChannel(index, Number(value));
  }

  return <form className="color-guess" onSubmit={(event) => {
    event.preventDefault();
    if (!invalidChannel) onGuess(rgb);
  }}>
    <h2 id="color-guess-title" tabIndex={-1}>Recreate the color</h2>
    <Swatch label="Your guess" rgb={rgb} showHex={false} />
    <div className="color-controls">
      <div className="color-fields">
        {channels.map((name, index) => <div className="color-channel" key={name}>
          <label htmlFor={'color-slider-' + index}>{name} pigment</label>
          <input id={'color-value-' + index} aria-label={name + ' value'}
            type="number" inputMode="numeric" min="0" max={MAX_PIGMENT} step="1"
            value={channelDraft?.index === index ? channelDraft.value : pigments[index]}
            aria-invalid={channelDraft?.index === index && invalidChannel || undefined}
            onBlur={() => { if (!invalidChannel) setChannelDraft(null); }}
            onChange={(event) => enterChannel(index, event.currentTarget)} />
          <input className={'color-slider color-slider-' + index} id={'color-slider-' + index}
            type="range" min="0" max={MAX_PIGMENT} value={pigments[index]}
            onChange={(event) => {
              setChannel(index, Number(event.target.value));
              setChannelDraft(null);
            }} />
        </div>)}
        <div className="color-tone">
          <div className="color-tone-label"><label htmlFor="color-tone">White / Black</label><span>{toneLabel}</span></div>
          <input id="color-tone" type="range" min={-MAX_TONE} max={MAX_TONE} value={tone} aria-valuetext={toneLabel}
            onChange={(event) => setTone(Number(event.target.value))} />
          <div className="color-tone-scale" aria-hidden="true"><span>Black</span><span>Neutral</span><span>White</span></div>
        </div>
      </div>
    </div>
    {invalidChannel && <p className="color-error" role="status">Enter a whole number from 0 to {MAX_PIGMENT}.</p>}
    <button className="button button-primary" disabled={invalidChannel}>Submit guess <Icon name="arrow" /></button>
  </form>;
}

function ColorHistory({ history }) {
  const { played, average, best } = colorStatistics(history);
  if (!played) return null;
  return <details className="color-history">
    <summary>Your stats and history</summary>
    <dl className="color-stats">
      <div><dt>Played</dt><dd>{played}</dd></div>
      <div><dt>Average</dt><dd>{average}<span>/100</span></dd></div>
      <div><dt>Best</dt><dd>{best}<span>/100</span></dd></div>
    </dl>
    <ul aria-label="Color Picker results">
      {history.map((entry) => <li key={entry.date}>
        <time dateTime={entry.date}>{dateFormat.format(new Date(entry.date + 'T12:00:00Z'))}</time>
        <strong>{entry.score}/100</strong>
      </li>)}
    </ul>
  </details>;
}

function ColorGame({ puzzle }) {
  const [history, setHistory] = useState(loadColorHistory);
  const [deadline, setDeadline] = useState(() => loadColorView(puzzle.date));
  const [duration, setDuration] = useState(String(DEFAULT_DURATION));
  const [now, setNow] = useState(Date.now);
  const [saved, setSaved] = useState(true);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const card = useRef(null);
  const focusOnTransition = useRef(false);
  const result = history.find((entry) => entry.date === puzzle.date);
  const phase = result ? 'result' : colorViewPhase(deadline, now);
  const nextAt = phase === 'pause' ? deadline + COLOR_PAUSE_MS : deadline;
  const seconds = Math.max(0, Math.ceil((nextAt - now) / 1000));

  useEffect(() => {
    if (phase !== 'view' && phase !== 'pause') return;
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 100);
    const timeout = setTimeout(tick, Math.max(nextAt - Date.now(), 0));
    return () => { clearInterval(interval); clearTimeout(timeout); };
  }, [phase, nextAt]);

  useEffect(() => {
    if (!focusOnTransition.current) return;
    if (phase === 'start') card.current?.querySelector('#color-show')?.focus();
    if (phase === 'result') card.current?.querySelector('#color-result-title')?.focus();
    if (phase === 'guess') card.current?.querySelector('#color-guess-title')?.focus();
    if (phase === 'view') card.current?.querySelector('#color-hide')?.focus();
    if (phase === 'pause') card.current?.querySelector('#color-pause')?.focus();
  }, [phase]);

  function changeView(value) {
    focusOnTransition.current = true;
    setNow(Date.now());
    setDeadline(value);
    setSaved(saveColorView(puzzle.date, value));
  }

  function submit(guess) {
    focusOnTransition.current = true;
    const { result: entry, saved: persisted } = saveColorResult(puzzle, guess);
    setSaved(persisted);
    setHistory((previous) => [entry, ...previous.filter((item) => item.date !== entry.date)]
      .sort((a, b) => b.date.localeCompare(a.date)));
  }

  function restart() {
    setConfirmRestart(false);
    const persisted = resetColorGame(puzzle.date);
    setSaved(persisted);
    if (!persisted) return;
    focusOnTransition.current = true;
    setDeadline(null);
    setHistory((previous) => previous.filter((entry) => entry.date !== puzzle.date));
  }

  const validDuration = /^\d{1,2}$/.test(duration) && Number(duration) >= 1 && Number(duration) <= 60;
  return <section className="paper color-card" ref={card} aria-labelledby="color-title">
    <header className="color-heading">
      <h1 id="color-title">Color Picker</h1>
      <time dateTime={puzzle.date}>{dateFormat.format(new Date(puzzle.date + 'T12:00:00Z'))}</time>
    </header>
    {phase === 'start' && <div className="color-start">
      <p>Study a color, then recreate it from memory.</p>
      <div className="color-start-controls">
        <label htmlFor="color-duration">Viewing time (seconds)</label>
        <input id="color-duration" type="number" min="1" max="60" value={duration}
          onChange={(event) => setDuration(event.target.value)} />
        <button id="color-show" type="button" className="button button-primary" disabled={!validDuration}
          onClick={() => changeView(Date.now() + Number(duration) * 1000)}>Show color <Icon name="arrow" /></button>
      </div>
    </div>}
    {phase === 'view' && <div className="color-view">
      <p>Remember this color. <span role="timer">{seconds}s left</span></p>
      <div className="color-target" role="img" aria-label="Target color swatch"
        style={{ backgroundColor: puzzle.hex }} />
      <button id="color-hide" type="button" className="button button-primary"
        onClick={() => changeView(Date.now())}>I’m ready to guess <Icon name="arrow" /></button>
    </div>}
    {phase === 'pause' && <p className="color-pause" id="color-pause" tabIndex={-1}>
      Get ready to mix. <span role="timer">{seconds}s</span>
    </p>}
    {phase === 'guess' && <GuessForm onGuess={submit} />}
    {phase === 'result' && <div className="color-result">
      <h2 id="color-result-title" tabIndex={-1}>{result.score}<span>/100</span> match</h2>
      <div className="color-comparison">
        <Swatch label="Target color" rgb={hexToRgb(result.target)} />
        <Swatch label="Your guess" rgb={hexToRgb(result.guess)} />
      </div>
      <p>A new color opens at midnight Central.</p>
    </div>}
    {!saved && <p className="storage-warning" role="status">This browser couldn’t save your Color Picker progress.</p>}
    {phase !== 'start' && <div className="color-tools">
      <button type="button" className="text-button" onClick={() => setConfirmRestart(true)}><Icon name="restart" /> Restart Game</button>
    </div>}
    <ColorHistory history={history} />
    {confirmRestart && <Modal title="Start Color Picker again?" onClose={() => setConfirmRestart(false)}>
      <p>This clears today’s attempt and score. Previous days are kept.</p>
      <div className="modal-actions">
        <button className="button button-outline" onClick={() => setConfirmRestart(false)}>Keep playing</button>
        <button className="button button-primary" onClick={restart}>Erase &amp; restart</button>
      </div>
    </Modal>}
  </section>;
}

export default function ColorPickerPage() {
  const [date, setDate] = useState(() => centralDate());
  useEffect(() => {
    const update = () => setDate(centralDate());
    const timer = setInterval(update, 1000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return <ColorGame key={date} puzzle={dailyColor(date)} />;
}
