// Pure game logic for «Кругозор»: answer matching, item counts, orb thresholds. No Svelte here.

export const HEARTS = 3;
export const WIN_ORBS = 6;

/** Number of scorable items in a puzzle. */
export function itemCount(p) {
  if (p.engine === 'pairs') return p.left.length;
  if (p.engine === 'groups') return p.cards.length;
  return p.items.length;
}

/** Correct answers needed for orb 1, 2, 3 — as in Daily Orbs: 2, then +3 (5), then the rest (10; 10 of 12 in groups). */
export function thresholds(n) {
  if (n < 8) return [Math.ceil(n / 3), Math.ceil((2 * n) / 3), n];
  return [2, 5, Math.min(n, 10)];
}

export function orbsFor(correct, n) {
  return thresholds(n).filter((t) => correct >= t).length;
}

export function correctCount(s) {
  return Object.values(s.ok).filter((v) => v === true).length;
}

export function freshState() {
  return { hearts: HEARTS, ok: {}, tries: {}, done: false, gaveUp: false };
}

export function norm(s) {
  return String(s)
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"“”'’.,!?:;()\-–—\s]/g, '');
}

/** Every accepted spelling: the whole answer and each side of "→", "—", "/" or a parenthesis. */
export function variants(answer) {
  const parts = String(answer).split(/→|—|\/|\(|\)/).map((x) => x.trim()).filter(Boolean);
  return [...new Set([answer, ...parts].map(norm).filter(Boolean))];
}

function lev(a, b) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}

/** Lenient check: exact after normalising, or 1 typo for 5+ letters, 2 typos for 9+. */
export function matches(guess, answer) {
  const g = norm(guess);
  if (!g) return false;
  return variants(answer).some((v) => {
    if (v === g) return true;
    const tol = v.length >= 9 ? 2 : v.length >= 5 ? 1 : 0;
    return tol > 0 && lev(g, v) <= tol;
  });
}

/** Letter mask hint for the reveal engine: after 1 miss show the length, after 2 also the first letter. */
export function maskHint(answer, misses) {
  if (!misses) return '';
  const main = String(answer).split(/—|\(/)[0].trim();
  return main
    .split('')
    .map((ch, i) => (/[\s\-]/.test(ch) ? ch : misses >= 2 && i === 0 ? ch : '_'))
    .join(' ');
}
