export function routeFromHash(hash) {
  const value = String(hash || '').replace(/^#\/?/, '').split(/[?&]/, 1)[0].toLowerCase();
  return value === 'middle-word' ? 'middle-word' : 'trivia';
}

export function titleForRoute(route) {
  return route === 'middle-word' ? 'Middle Word — Third Time' : 'Third Time — Daily Trivia';
}
