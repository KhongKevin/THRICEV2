import { BRAND_NAME } from './brand.js';

export function routeFromHash(hash) {
  const value = String(hash || '').replace(/^#\/?/, '').split(/[?&]/, 1)[0].toLowerCase();
  if (value === 'middle-word') return 'middle-word';
  if (value === 'five-letters') return 'five-letters';
  if (value === 'daily-tens') return 'daily-tens';
  if (value === 'crossword') return 'crossword';
  if (value === 'color-picker') return 'color-picker';
  if (value === 'link') return 'link';
  return 'trivia';
}

export function titleForRoute(route) {
  const names = {
    'daily-tens': 'Daily Tens', 'five-letters': 'Five Letters', crossword: 'Crossword',
    'color-picker': 'Color Picker', 'middle-word': 'Middle Word',
    link: 'Link!',
  };
  return Object.hasOwn(names, route) ? names[route] + ' — ' + BRAND_NAME : BRAND_NAME + ' — Daily Trivia';
}
