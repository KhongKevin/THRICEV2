import { useEffect, useRef } from 'react';
import Icon from './Icon.jsx';
import { BRAND_NAME } from '../utils/brand.js';

const games = {
  trivia: 'Trivia',
  'middle-word': 'Middle Word',
  'five-letters': 'Five Letters',
  'daily-tens': 'Daily Tens',
  crossword: 'Crossword',
  'color-picker': 'Color Picker',
  link: 'Link!',
};

export default function Header({ activeGame, onHelp, onNavigate }) {
  const menu = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    function closeOutside(event) {
      if (menu.current && !menu.current.contains(event.target)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);

  useEffect(() => { menu.current.open = false; }, [activeGame]);

  function closeAndFocus() {
    menu.current.open = false;
    trigger.current.focus();
  }

  return (
    <header className="site-header">
      <div className="brand" aria-label={BRAND_NAME}>
        <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
        <span>{BRAND_NAME}</span>
      </div>
      <div className="header-actions">
        <details className="game-menu" ref={menu} onKeyDown={(event) => {
          if (event.key === 'Escape' && menu.current.open) {
            event.preventDefault();
            closeAndFocus();
          }
        }}>
          <summary ref={trigger} aria-label={'Switch game. Current game: ' + games[activeGame]}>
            {games[activeGame]}
          </summary>
          <nav className="game-nav" aria-label="Games">
            {Object.entries(games).map(([route, name]) => (
              <a key={route} href={'#/' + route} aria-current={activeGame === route ? 'page' : undefined}
                onClick={(event) => {
                  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                  menu.current.open = false;
                  onNavigate();
                }}>{name}</a>
            ))}
          </nav>
        </details>
        <button className="help-button" onClick={onHelp} aria-label="How to play"><Icon name="help" /><span>How to play</span></button>
      </div>
    </header>
  );
}
