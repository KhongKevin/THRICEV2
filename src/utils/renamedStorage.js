export function readRenamedSave(key, previousKey) {
  const current = localStorage.getItem(key);
  if (current !== null) return current;
  const previous = localStorage.getItem(previousKey);
  if (previous !== null) {
    try {
      localStorage.setItem(key, previous);
      localStorage.removeItem(previousKey);
    } catch {
      // The old value is still available for this session if migration fails.
    }
  }
  return previous;
}

export function clearRenamedSave(key, previousKey) {
  localStorage.removeItem(previousKey);
  localStorage.removeItem(key);
}
