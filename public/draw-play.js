'use strict';
/* Scribble Rush - a family's phone or iPad: the artist draws here. */

let pad = null;
let ctx = null;
let inkId = -1;
let lastPt = null;
let down = false;
let batch = [];
let busy = false;
let deadline = null;

function wipe() { if (ctx) ctx.clearRect(0, 0, 1000, 1000); lastPt = null; }
function plot(p) {
  ctx.strokeStyle = '#1b1f4d'; ctx.fillStyle = '#1b1f4d'; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (p[2] || !lastPt) { ctx.beginPath(); ctx.arc(p[0], p[1], 4.5, 0, 7); ctx.fill(); }
  else { ctx.beginPath(); ctx.moveTo(lastPt[0], lastPt[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); }
  lastPt = p;
}
function add(e, start) {
  const r = pad.getBoundingClientRect();
  const x = Math.max(0, Math.min(1000, Math.round(((e.clientX - r.left) / r.width) * 1000)));
  const y = Math.max(0, Math.min(1000, Math.round(((e.clientY - r.top) / r.height) * 1000)));
  if (!start && lastPt && Math.abs(x - lastPt[0]) + Math.abs(y - lastPt[1]) < 5) return;
  const p = start ? [x, y, 1] : [x, y];
  plot(p);
  batch.push(p);
}

// Pen strokes are sent a few at a time, strictly in order.
setInterval(() => {
  if (busy || !batch.length || !S || S.phase !== 'drawing') return;
  busy = true;
  gact('stroke', { pts: batch.splice(0, 120) }).then(() => { busy = false; });
}, 60);

setInterval(() => {
  const c = document.getElementById('clock');
  if (!c) return;
  if (deadline == null) { c.textContent = ''; return; }
  const secs = Math.ceil(Math.max(0, deadline - performance.now()) / 1000);
  c.textContent = secs;
  c.classList.toggle('low', secs <= 5);
}, 200);

const RULES = 'No letters, no numbers, no talking, no pointing!';

playStart('draw', {
  path: '/draw/play',
  lobbyHint: 'One of you draws on this screen. The rest of your family watch the telly and shout out what it is.',
  mid: (st) => (['ready', 'drawing', 'turnEnd'].includes(st.phase) ? `Turn ${st.turn + 1} of ${st.turnsTotal}` : ''),
  viewKey: (st) => (st.phase === 'ready' ? (st.team === TEAM ? 'myReady' : 'theirReady')
    : st.phase === 'drawing' ? (st.team === TEAM ? 'draw' : 'watch') : 'end'),
  HTML: {
    myReady: () => '<p class="kick">Your turn to draw</p><h2>Choose your artist</h2>'
      + `<p class="wait">Only the artist looks at this screen. Everyone else: eyes on the telly.<br>${RULES}</p>`
      + '<button class="big go" id="gobtn">I\'m the artist. Start!</button>',
    theirReady: () => '<h2 id="trmsg"></h2><p class="wait">You\'ll see the secret word here. Keep it quiet, and shout if they cheat!</p>',
    draw: () => '<div class="row"><p class="dword" id="dword"></p><div id="clock" class="clock"></div></div>'
      + '<canvas id="pad" width="1000" height="1000"></canvas>'
      + '<div class="dbtns"><button class="big go" id="gotbtn">Got it!</button><button class="big alt" id="skipbtn"></button><button class="big alt" id="clearbtn">Wipe</button></div>',
    watch: () => '<p class="kick">Shh! They are drawing</p><h2 class="dsecret" id="dword"></h2><div id="clock" class="clock"></div>'
      + `<p class="wait">Keep it to yourselves.<br>${RULES} Shout if they cheat.</p>`,
    end: () => '<h2 id="endmsg"></h2><p class="wait" id="endsub"></p>',
  },
  wire(k) {
    if (k === 'myReady') document.getElementById('gobtn').onclick = () => gact('go');
    if (k !== 'draw') return;
    pad = document.getElementById('pad');
    ctx = pad.getContext('2d');
    inkId = -1; batch = []; down = false;
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); down = true; try { pad.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } add(e, true); });
    pad.addEventListener('pointermove', (e) => { if (down) { e.preventDefault(); add(e, false); } });
    ['pointerup', 'pointercancel'].forEach((n) => pad.addEventListener(n, () => { down = false; }));
    // the word goes with the press, so a double tap can't score twice
    let held = 0;
    const press = (id, a) => {
      document.getElementById(id).onclick = () => {
        if (!S || !S.word || Date.now() - held < 900) return;
        held = Date.now();
        gact(a, { word: S.word });
      };
    };
    press('gotbtn', 'got');
    press('skipbtn', 'skip');
    document.getElementById('clearbtn').onclick = () => gact('clear');
  },
  fill(k, st) {
    deadline = st.timeLeft != null ? st._rx + st.timeLeft : null;
    const them = esc(st.teams[1 - TEAM].name);
    if (k === 'theirReady') set('trmsg', `${them} are picking their artist`);
    if (k === 'draw' || k === 'watch') document.getElementById('dword').textContent = st.word || '';
    if (k === 'draw') {
      if (st.inkId !== inkId) { wipe(); inkId = st.inkId; batch = []; }
      const sk = document.getElementById('skipbtn');
      sk.textContent = `Skip (${st.skipsLeft})`;
      sk.disabled = st.skipsLeft <= 0;
    }
    if (k === 'end') {
      const n = st.got.length;
      set('endmsg', `${st.team === TEAM ? 'You' : them} got ${n} ${n === 1 ? 'word' : 'words'}`);
      set('endsub', esc(st.got.join(', ')) + (st.missed ? `${n ? '<br>' : ''}The last one was: <b>${esc(st.missed)}</b>` : ''));
    }
  },
});
