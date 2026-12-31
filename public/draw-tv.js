'use strict';
/* Scribble Rush - the big screen. The word is never sent here. */

const pad = el('pad');
const ctx = pad.getContext('2d');
let inkId = -1;
let last = null;      // the end of the line being drawn
let deadline = null;
let lastTick = null;
let flashTimer = null;

function wipe() { ctx.clearRect(0, 0, 1000, 1000); last = null; }
function plot(pts) {
  ctx.strokeStyle = '#1b1f4d'; ctx.fillStyle = '#1b1f4d'; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const p of pts) {
    if (p[2] || !last) { ctx.beginPath(); ctx.arc(p[0], p[1], 4.5, 0, 7); ctx.fill(); }
    else { ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); }
    last = p;
  }
}
function onInk(m) {
  if (m.full) {
    wipe(); inkId = m.id;
    m.full.forEach((stroke) => plot(stroke.map((p, i) => (i ? p : [p[0], p[1], 1]))));
    return;
  }
  if (m.id !== inkId) { wipe(); inkId = m.id; }
  plot(m.add);
}

function renderGame(st) {
  const playing = ['ready', 'drawing', 'turnEnd'].includes(st.phase);
  el('roundlabel').textContent = playing ? 'Scribble Rush' : '';
  el('qlabel').textContent = playing ? `Turn ${st.turn + 1} of ${st.turnsTotal}` : '';
  if (st.inkId !== inkId) { wipe(); inkId = st.inkId; }
  deadline = st.timeLeft != null ? st._rx + st.timeLeft : null;
  lastTick = null;
  el('dtimer').classList.toggle('hide', deadline == null);
  if (!playing) return;

  const name = esc(st.teams[st.team].name);
  el('dturn').textContent = st.phase === 'turnEnd' ? 'Time\'s up' : 'Now drawing';
  el('dwho').innerHTML = `<b class="c${st.team}">${name}</b>`;
  el('dhint').textContent = st.phase === 'drawing'
    ? 'Shout out what it is! The artist says nothing: no letters, no numbers, no pointing.'
    : st.phase === 'ready' ? 'Choose your artist, then the artist presses Start on your device.' : '';
  el('dgot').innerHTML = st.got.map((w) => `<span>✓ ${esc(w)}</span>`).join('');
  el('dcount').firstElementChild.textContent = st.got.length;

  const over = el('dover');
  const ev = st.event;
  if (st.phase === 'ready') {
    over.className = 'show';
    over.innerHTML = `<b class="c${st.team}">${name}</b><span>pick your artist</span><small>Everyone else in the family: eyes on this screen</small>`;
  } else if (st.phase === 'turnEnd') {
    over.className = 'show';
    over.innerHTML = `<span>${st.got.length} ${st.got.length === 1 ? 'word' : 'words'}!</span>`
      + (st.missed ? `<small>That last one was: ${esc(st.missed)}</small>` : '')
      + `<small>Press <b>${esc(st.nextLabel)}</b> on a phone or iPad</small>`;
  } else if (st._fresh && ev && ev.kind === 'got') {
    over.className = 'show pop';
    over.innerHTML = `<span class="good">✓ ${esc(ev.word)}</span>`;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { if (S && S.phase === 'drawing') over.className = ''; }, 900);
  } else if (!(ev && ev.kind === 'got')) {
    over.className = '';
  }

  if (st._fresh && ev) {
    if (ev.kind === 'go') Snd.sting();
    if (ev.kind === 'got') Snd.ding();
    if (ev.kind === 'skip' || ev.kind === 'clear') Snd.blip();
    if (ev.kind === 'time') Snd.wrong();
    if (ev.kind === 'gameOver') Snd.fanfare();
  }
}

setInterval(() => {
  if (deadline == null || !S) return;
  const secs = ring(el('dtimer'), Math.max(0, deadline - performance.now()), S.timerTotal);
  if (secs <= 5 && secs > 0 && secs !== lastTick) { lastTick = secs; Snd.tick(); }
}, 100);

tvStart('draw', { lobby: 's-lobby', ready: 's-draw', drawing: 's-draw', turnEnd: 's-draw', gameOver: 's-over' }, renderGame, { ink: onInk });
