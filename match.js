'use strict';
// Forgiving answer matcher: ignores case, punctuation, little words, plurals,
// "-ing" endings and small typos. Each answer on the board has a display text
// plus a list of other words that also count.

const STOP = new Set([
  'the', 'a', 'an', 'my', 'your', 'our', 'their', 'his', 'her', 'some', 'to', 'of', 'and',
  'in', 'on', 'at', 'for', 'with', 'it', 'its', 'is', 'are', 'be', 'you', 'i', 'im', 'we',
  'they', 'that', 'this', 'so', 'very', 'really', 'just',
]);

function stem(w) {
  if (/^\d+$/.test(w)) return w;
  if (w.length > 3) {
    if (w.endsWith('ies')) w = w.slice(0, -3) + 'y';
    else if (w.length > 5 && w.endsWith('oes')) w = w.slice(0, -2);
    else if (/(ch|sh|ss|x|z)es$/.test(w)) w = w.slice(0, -2);
    else if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  }
  if (w.length > 5 && w.endsWith('ing')) {
    w = w.slice(0, -3);
    if (/(.)\1$/.test(w) && !/(ss|ll|ff|zz)$/.test(w)) w = w.slice(0, -1);
  }
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  if (w.length > 2) w = w.replace(/(ie|y)$/, 'i');
  return w;
}

function tokens(s) {
  const raw = String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’‘`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  const kept = raw.filter((w) => !STOP.has(w));
  return (kept.length ? kept : raw).map(stem);
}

// Edit distance where swapping two neighbouring letters counts as one slip.
function distance(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev2 = null;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

// 2 = same, 1 = near enough (typo), 0 = no.
function close(win, cand) {
  if (win === cand) return 2;
  if (cand.length >= 3 && win.length >= 3 && (win + 'e' === cand || win === cand + 'e')) return 2;
  const L = cand.length;
  const allowed = L <= 4 ? 0 : L <= 7 ? 1 : 2;
  if (allowed && win[0] === cand[0] && Math.abs(win.length - L) <= allowed && distance(win, cand) <= allowed) return 1;
  return 0;
}

// Does the wanted phrase appear anywhere in what was typed?
function phraseIn(G, C) {
  const cand = C.join('');
  const n = C.length;
  let best = 0;
  for (const size of [n, n - 1, n + 1]) {
    if (size < 1 || size > G.length) continue;
    for (let i = 0; i + size <= G.length; i++) {
      const q = close(G.slice(i, i + size).join(''), cand);
      if (q > best) best = q;
      if (best === 2) return 2;
    }
  }
  return best;
}

// Returns the index of the answer the guess matches, or -1.
// isOpen(i) says whether answer i is still hidden; a still-hidden answer is
// preferred when the guess names two things at once.
function bestMatch(guess, answers, isOpen) {
  const G = tokens(guess);
  if (!G.length) return -1;
  const hits = [];
  answers.forEach((a, i) => {
    let b = null;
    for (const c of [a.text, ...(a.aliases || [])]) {
      const C = tokens(c);
      if (!C.length) continue;
      const q = phraseIn(G, C);
      if (!q) continue;
      const str = C.join('');
      if (!b || q > b.q || (q === b.q && str.length > b.str.length)) b = { i, q, str };
    }
    if (b) hits.push(b);
  });
  if (!hits.length) return -1;
  hits.sort((x, y) => y.q - x.q || y.str.length - x.str.length || x.i - y.i);
  const top = hits[0];
  if (isOpen && !isOpen(top.i)) {
    const alt = hits.find((h) => isOpen(h.i) && h.q === top.q && !top.str.includes(h.str));
    if (alt) return alt.i;
  }
  return top.i;
}

module.exports = { bestMatch, tokens, stem, distance };
