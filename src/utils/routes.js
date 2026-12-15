export function routeFromHash(hash) {
  const value = String(hash || '').replace(/^#\/?/, '').split(/[?&]/, 1)[0].toLowerCase();
  if (value === 'middle-word') return 'middle-word';
  if (value === 'five-letters') return 'five-letters';
  if (value === 'daily-tens') return 'daily-tens';
  return 'trivia';
}

export function titleForRoute(route) {
  if (route === 'daily-tens') return 'Daily Tens — Third Time';
  if (route === 'five-letters') return 'Five Letters — Third Time';
  return route === 'middle-word' ? 'Middle Word — Third Time' : 'Third Time — Daily Trivia';
}
