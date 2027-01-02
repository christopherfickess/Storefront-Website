// Finds products and pages for what somebody typed. Every word has to fit, and a word may be unfinished.
const wordsOf = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/(\w)-(?=\w)/g, "$1").split(/[^a-z0-9]+/).filter(Boolean);

// Whether one letter was missed, added, swapped with its neighbor or wrong.
export function isNear(typed, word) {
  if (Math.abs(typed.length - word.length) > 1) return false;
  let start = 0;
  while (start < typed.length && typed[start] === word[start]) start++;
  const [a, b] = [typed.slice(start), word.slice(start)];
  return a.slice(1) === b.slice(1) || a === b.slice(1) || a.slice(1) === b || (a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2));
}

// The fields that count, and how much. A name says more than a description.
const FIELDS = { name: 8, maker: 5, category: 3, text: 1 };

function scoreOf(item, typed, fits) {
  let total = 0;
  for (const word of typed) {
    let best = 0;
    for (const [field, weight] of Object.entries(FIELDS)) {
      const found = wordsOf(item[field] ?? "").filter((other) => fits(word, other));
      if (found.length) best = Math.max(best, weight + (found.includes(word) ? weight / 2 : 0));
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}

export function find(items, text) {
  const typed = wordsOf(text);
  if (!typed.length) return [];
  const search = (fits) => items.map((item) => ({ item, score: scoreOf(item, typed, fits) })).filter(({ score }) => score).sort((a, b) => b.score - a.score).map(({ item }) => item);
  const starts = (word, other) => other.startsWith(word);
  const found = search(starts);
  // Typing mistakes only count when nothing else fits, and not in short words.
  return found.length ? found : search((word, other) => starts(word, other) || (word.length > 3 && isNear(word, other)));
}
