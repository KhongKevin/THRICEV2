import Icon from './Icon.jsx';
import { BRAND_NAME } from '../utils/brand.js';

export default function Header({ activeGame, onHelp }) {
  return (
    <header className="site-header">
      <div className="brand" aria-label={BRAND_NAME}>
        <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
        <span>{BRAND_NAME}</span>
      </div>
      <div className="header-actions">
        <nav className="game-nav" aria-label="Games">
          <a href="#/trivia" aria-current={activeGame === 'trivia' ? 'page' : undefined}>Trivia</a>
          <a href="#/middle-word" aria-current={activeGame === 'middle-word' ? 'page' : undefined}>Middle Word</a>
          <a href="#/five-letters" aria-current={activeGame === 'five-letters' ? 'page' : undefined}>Five Letters</a>
          <a href="#/daily-tens" aria-current={activeGame === 'daily-tens' ? 'page' : undefined}>Daily Tens</a>
          <a href="#/crossword" aria-current={activeGame === 'crossword' ? 'page' : undefined}>Crossword</a>
          <a href="#/color-picker" aria-current={activeGame === 'color-picker' ? 'page' : undefined}>Color Picker</a>
        </nav>
        <button className="help-button" onClick={onHelp}><Icon name="help" /><span>How to play</span></button>
      </div>
    </header>
  );
}
