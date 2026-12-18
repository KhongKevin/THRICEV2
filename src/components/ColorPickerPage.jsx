import { useEffect, useRef, useState } from 'react';
import { centralDate } from '../utils/centralDate.js';
import {
  colorStatistics, dailyColor, DEFAULT_DURATION, DEFAULT_GUESS, hexToRgb,
  loadColorHistory, loadColorView, rgbFromWheel, rgbToHex, saveColorResult,
  saveColorView, wheelFromRgb,
} from '../utils/colorPicker.js';
import Icon from './Icon.jsx';
import './colorPicker.css';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const channels = ['Red', 'Green', 'Blue'];

export function ColorPickerRules() {
  return <>
    <p>Study the daily color, then recreate it from memory with the color wheel, RGB controls, or a hex code.</p>
    <p>You get one scored guess each day. Your results and stats save in this browser.</p>
  </>;
}

function Swatch({ label, rgb }) {
  const hex = rgbToHex(rgb);
  return <figure className="color-swatch">
    <div style={{ backgroundColor: hex }} aria-hidden="true" />
    <figcaption>{label} <strong>{hex}</strong></figcaption>
  </figure>;
}

function ColorWheel({ rgb, onChange }) {
  const { hue, saturation } = wheelFromRgb(rgb);
  const angle = hue * Math.PI / 180;
  const x = 50 + 50 * Math.sin(angle) * saturation;
  const y = 50 - 50 * Math.cos(angle) * saturation;

  function selectPoint(event) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - bounds.left - bounds.width / 2;
    const dy = event.clientY - bounds.top - bounds.height / 2;
    onChange(rgbFromWheel(Math.atan2(dx, -dy) * 180 / Math.PI, Math.min(1, Math.hypot(dx, dy) / (bounds.width / 2))));
  }

  return <div className="color-wheel-wrap">
    <div className="color-wheel" aria-hidden="true"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        selectPoint(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) selectPoint(event);
      }}>
      <span style={{ left: x + '%', top: y + '%' }} />
    </div>
    <label className="color-hue" htmlFor="color-hue">Wheel hue <strong>{hue}°</strong></label>
    <input id="color-hue" type="range" min="0" max="359" value={hue}
      onChange={(event) => onChange(rgbFromWheel(Number(event.target.value), saturation || 1))} />
  </div>;
}

function GuessForm({ onGuess }) {
  const [rgb, setRgb] = useState(DEFAULT_GUESS);
  const [hexDraft, setHexDraft] = useState(null);
  const [channelDraft, setChannelDraft] = useState(null);
  const invalidHex = hexDraft !== null && !hexToRgb(hexDraft);
  const invalidChannel = channelDraft !== null && channelDraft.invalid;

  function applyColor(value) {
    setRgb(value);
    setHexDraft(null);
    setChannelDraft(null);
  }

  function setChannel(index, value) {
    setRgb((previous) => previous.map((channel, i) => i === index ? value : channel));
  }

  function enterChannel(index, input) {
    const value = input.value;
    const valid = !input.validity.badInput && /^\d{1,3}$/.test(value) && Number(value) <= 255;
    setChannelDraft({ index, value, invalid: !valid });
    setHexDraft(null);
    if (valid) setChannel(index, Number(value));
  }

  return <form className="color-guess" onSubmit={(event) => {
    event.preventDefault();
    if (!invalidHex && !invalidChannel) onGuess(rgb);
  }}>
    <h2 id="color-guess-title" tabIndex={-1}>Recreate the color</h2>
    <div className="color-controls">
      <ColorWheel rgb={rgb} onChange={applyColor} />
      <div className="color-fields">
        {channels.map((name, index) => <div className="color-channel" key={name}>
          <label htmlFor={'color-slider-' + index}>{name}</label>
          <input id={'color-value-' + index} aria-label={name + ' value'}
            type="number" inputMode="numeric" min="0" max="255" step="1"
            value={channelDraft?.index === index ? channelDraft.value : rgb[index]}
            aria-invalid={channelDraft?.index === index && invalidChannel || undefined}
            onBlur={() => { if (!invalidChannel) setChannelDraft(null); }}
            onChange={(event) => enterChannel(index, event.currentTarget)} />
          <input className={'color-slider color-slider-' + index} id={'color-slider-' + index}
            type="range" min="0" max="255" value={rgb[index]}
            onChange={(event) => {
              setChannel(index, Number(event.target.value));
              setHexDraft(null);
              setChannelDraft(null);
            }} />
        </div>)}
        <label className="color-hex" htmlFor="color-hex">Hex
          <input id="color-hex" type="text" value={hexDraft ?? rgbToHex(rgb)} maxLength={7}
            spellCheck={false} autoComplete="off" aria-invalid={invalidHex || undefined}
            onBlur={() => { if (!invalidHex) setHexDraft(null); }}
            onChange={(event) => {
              const draft = event.target.value;
              setHexDraft(draft);
              setChannelDraft(null);
              const parsed = hexToRgb(draft);
              if (parsed) setRgb(parsed);
            }} />
        </label>
      </div>
    </div>
    {(invalidHex || invalidChannel) && <p className="color-error" role="status">
      {invalidHex ? 'Enter a six-digit hex code, such as #6188A8.' : 'Enter a whole number from 0 to 255.'}
    </p>}
    <Swatch label="Your guess" rgb={rgb} />
    <button className="button button-primary" disabled={invalidHex || invalidChannel}>Submit guess <Icon name="arrow" /></button>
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
  const card = useRef(null);
  const focusOnTransition = useRef(false);
  const result = history.find((entry) => entry.date === puzzle.date);
  const phase = result ? 'result' : deadline === null ? 'start' : deadline > now ? 'view' : 'guess';
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));

  useEffect(() => {
    if (phase !== 'view') return;
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 100);
    const timeout = setTimeout(tick, Math.max(deadline - Date.now(), 0));
    return () => { clearInterval(interval); clearTimeout(timeout); };
  }, [phase, deadline]);

  useEffect(() => {
    if (!focusOnTransition.current) return;
    if (phase === 'result') card.current?.querySelector('#color-result-title')?.focus();
    if (phase === 'guess') card.current?.querySelector('#color-guess-title')?.focus();
    if (phase === 'view') card.current?.querySelector('#color-hide')?.focus();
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
        <button type="button" className="button button-primary" disabled={!validDuration}
          onClick={() => changeView(Date.now() + Number(duration) * 1000)}>Show color <Icon name="arrow" /></button>
      </div>
    </div>}
    {phase === 'view' && <div className="color-view">
      <p>Remember this color. <span role="timer">{seconds}s left</span></p>
      <div className="color-target" role="img" aria-label="Target color swatch"
        style={{ backgroundColor: puzzle.hex }} />
      <button id="color-hide" type="button" className="button button-primary"
        onClick={() => changeView(0)}>I’m ready to guess <Icon name="arrow" /></button>
    </div>}
    {phase === 'guess' && <GuessForm onGuess={submit} />}
    {phase === 'result' && <div className="color-result">
      <h2 id="color-result-title" tabIndex={-1}>{result.score}<span>/100</span> match</h2>
      <div className="color-comparison">
        <Swatch label="Target color" rgb={puzzle.rgb} />
        <Swatch label="Your guess" rgb={hexToRgb(result.guess)} />
      </div>
      <p>A new color opens at midnight Central.</p>
    </div>}
    {!saved && <p className="storage-warning" role="status">This browser couldn’t save your Color Picker progress.</p>}
    <ColorHistory history={history} />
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
