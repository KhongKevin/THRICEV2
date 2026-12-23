import { useEffect, useState } from 'react';
import DailyTensPage, { DailyTensRules } from './components/DailyTensPage.jsx';
import CrosswordPage, { CrosswordRules } from './components/CrosswordPage.jsx';
import ColorPickerPage, { ColorPickerRules } from './components/ColorPickerPage.jsx';
import LinkPage, { LinkRules } from './components/LinkPage.jsx';
import FiveLettersPage, { FiveLettersRules } from './components/FiveLettersPage.jsx';
import Header from './components/Header.jsx';
import Icon from './components/Icon.jsx';
import MiddleWordPage from './components/MiddleWordPage.jsx';
import Modal from './components/Modal.jsx';
import TriviaPage from './components/TriviaPage.jsx';
import { routeFromHash, titleForRoute } from './utils/routes.js';

function TriviaHelp({ onClose }) {
  return (
    <Modal title="Three clues. One answer." onClose={onClose}>
      <p>Each day has 5 rounds. In every round, all three clues point to the same answer.</p>
      <ol className="rules-list"><li><strong>Start with the tricky one.</strong> A correct answer on clue 1 earns 3 points, clue 2 earns 2, and clue 3 earns 1.</li><li><strong>Keep moving.</strong> A wrong answer or “I don’t know” reveals the next clue. Miss all three and the answer is revealed for 0 points.</li><li><strong>Make your fifteen.</strong> Finish all five rounds to see your score out of 15.</li></ol>
      <p>Capitalization and punctuation don’t matter, and small typos are usually fine. Progress saves in this browser.</p>
      <button className="button button-primary" onClick={onClose}>Got it<Icon name="check" /></button>
    </Modal>
  );
}

function MiddleWordHelp({ onClose }) {
  return (
    <Modal title="Find the word in between." onClose={onClose}>
      <p>Today’s answer sits somewhere between two words in alphabetical order. You have 10 accepted guesses to find it.</p>
      <ol className="rules-list"><li><strong>Stay inside the window.</strong> Your guess must be a listed word after the Earlier bound and before the Later bound.</li><li><strong>Move one wall.</strong> A miss tells you whether your word comes before or after the answer and replaces that side’s bound.</li><li><strong>Use the distance.</strong> The number is the exact count of positions between your guess and the answer in this game’s pinned dictionary list.</li></ol>
      <p>Repeated, out-of-range, and unlisted words do not use a turn. Progress saves in this browser.</p>
      <button className="button button-primary" onClick={onClose}>Let’s play<Icon name="check" /></button>
    </Modal>
  );
}

function FiveLettersHelp({ onClose }) {
  return (
    <Modal title="How to play Five Letters" onClose={onClose}>
      <FiveLettersRules />
      <p>A repeated letter only lights up as many times as it appears in the answer. A fresh puzzle opens at midnight Central.</p>
      <button className="button button-primary" onClick={onClose}>Got it<Icon name="check" /></button>
    </Modal>
  );
}

function DailyTensHelp({ onClose }) {
  return (
    <Modal title="How to play Daily Tens" onClose={onClose}>
      <DailyTensRules />
      <button className="button button-primary" onClick={onClose}>Got it<Icon name="check" /></button>
    </Modal>
  );
}

function CrosswordHelp({ onClose }) {
  return (
    <Modal title="How to play the Crossword" onClose={onClose}>
      <CrosswordRules />
      <button className="button button-primary" onClick={onClose}>Got it<Icon name="check" /></button>
    </Modal>
  );
}

function ColorPickerHelp({ onClose }) {
  return (
    <Modal title="How to play Color Picker" onClose={onClose}>
      <ColorPickerRules />
      <button className="button button-primary" onClick={onClose}>Got it<Icon name="check" /></button>
    </Modal>
  );
}

function LinkHelp({ onClose }) {
  return <Modal title="How to play Link" onClose={onClose}><LinkRules /><button className="button button-primary" onClick={onClose}>Got it<Icon name="check" /></button></Modal>;
}

const games = {
  trivia: { Page: TriviaPage, Help: TriviaHelp },
  'middle-word': { Page: MiddleWordPage, Help: MiddleWordHelp },
  'five-letters': { Page: FiveLettersPage, Help: FiveLettersHelp },
  'daily-tens': { Page: DailyTensPage, Help: DailyTensHelp },
  crossword: { Page: CrosswordPage, Help: CrosswordHelp },
  'color-picker': { Page: ColorPickerPage, Help: ColorPickerHelp },
  link: { Page: LinkPage, Help: LinkHelp },
};

export default function App() {
  const [route, setRoute] = useState(() => routeFromHash(window.location.hash));
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    const updateRoute = () => setRoute(routeFromHash(window.location.hash));
    window.addEventListener('hashchange', updateRoute);
    return () => window.removeEventListener('hashchange', updateRoute);
  }, []);

  useEffect(() => {
    document.title = titleForRoute(route);
    setShowHelp(false);
  }, [route]);

  const isMiddleWord = route === 'middle-word';
  const { Page, Help } = games[route];
  function focusMain() {
    const main = document.getElementById('main-content');
    main?.focus();
    main?.scrollIntoView({ block: 'start' });
  }
  return (
    <div className={`app-shell ${isMiddleWord ? 'middle-word-shell' : ''}`}>
      <a className="skip-link" href="#main-content" onClick={(event) => { event.preventDefault(); focusMain(); }}>Skip to game</a>
      <Header activeGame={route} onHelp={() => setShowHelp(true)} onNavigate={focusMain} />
      <main id="main-content" tabIndex={-1}>
        <Page />
      </main>
      {(route === 'trivia' || isMiddleWord) && <footer className="site-footer">{isMiddleWord ? <><span>TEN GUESSES. CLOSE THE GAP.</span><span>Alphabetical order is the only clue.</span></> : <><span>FIVE ROUNDS. A LITTLE WISER.</span><span>Take your time. There’s no timer.</span></>}</footer>}
      {showHelp && <Help onClose={() => setShowHelp(false)} />}
    </div>
  );
}
