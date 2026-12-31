'use strict';
/* The big screen. */

const el = (id) => document.getElementById(id);
const SCREEN = {
  lobby: 's-lobby', roundIntro: 's-intro',
  faceoff: 's-board', decide: 's-board', play: 's-board', steal: 's-board', roundEnd: 's-board',
  gameOver: 's-over',
  finalIntro: 's-final', finalReady: 's-final', finalRun: 's-final', finalReveal: 's-final', finalDone: 's-final',
};
const PLAYING = ['faceoff', 'decide', 'play', 'steal', 'roundEnd'];

let S = null;
let prev = null;
let boardKey = '';
let deadline = null;
let timerTotal = 0;
let lastTick = null;

const queue = makeQueue(render, suspense);
connect({ role: 'tv' }, (st) => queue.push(st));
// Opening this screen tells the families' devices which game is on.
fetch('/api/activate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game: 'showdown' }) }).catch(() => {});

// ---------- the pause between a guess and its result ----------
function suspense(st) {
  const ev = st.event;
  if (!ev || !ev.text || (ev.kind !== 'correct' && ev.kind !== 'wrong')) return 0;
  const b = el('bubble');
  b.textContent = '“' + ev.text + '”';
  b.className = 'show t' + ev.team;
  Snd.blip();
  deadline = null;
  return 1300;
}

// ---------- drawing ----------
function render(st) {
  prev = S;
  S = st;
  document.body.dataset.phase = st.phase;
  document.querySelectorAll('.screen').forEach((sec) => sec.classList.toggle('on', sec.id === SCREEN[st.phase]));
  el('bubble').className = '';

  st.teams.forEach((t, i) => {
    const box = el('team' + i);
    box.querySelector('.tname').textContent = t.name;
    countTo(box.querySelector('.tscore'), t.score);
    box.classList.toggle('active', st.turn === i || (st.phase === 'faceoff' && st.turn == null));
    box.classList.toggle('winner', st.phase === 'roundEnd' && st.roundWinner === i);
  });

  const multName = st.mult === 2 ? ' · Double points' : '';
  el('roundlabel').textContent = st.round
    ? (st.tiebreak ? 'Tiebreak' : `Round ${st.round} of ${st.settings.rounds}`) + multName : '';
  countTo(el('pot'), st.phase === 'roundEnd' ? st.roundPoints : st.pot);
  el('potwrap').classList.toggle('hide', !PLAYING.includes(st.phase));

  if (st.phase === 'lobby') renderLobby(st);
  if (st.phase === 'roundIntro') renderIntro(st);
  if (PLAYING.includes(st.phase)) renderBoard(st);
  if (st.phase === 'gameOver') renderOver(st);
  if (st.final && SCREEN[st.phase] === 's-final') renderFinal(st);

  deadline = deadlineOf(st);
  timerTotal = st.timerTotal;
  lastTick = null;
  renderControls(st);
  Sky.party(st.phase === 'gameOver' || (st.phase === 'finalDone' && st.final && st.final.win));
  if (st._fresh) effects(st);
}

function countTo(node, to) {
  const from = Number(node.dataset.v || 0);
  node.dataset.v = to;
  if (from === to || !S || !S._fresh) { node.textContent = to; return; }
  const t0 = performance.now();
  (function step(t) {
    const k = Math.min(1, (t - t0) / 700);
    node.textContent = Math.round(from + (to - from) * k);
    if (k < 1 && Number(node.dataset.v) === to) requestAnimationFrame(step);
  })(t0);
}

let joinSet = false;
function renderLobby(st) {
  st.teams.forEach((t, i) => {
    const j = el('join' + i);
    j.querySelector('.jname').textContent = t.name;
    const n = st.presence ? st.presence.teams[i] : 0;
    j.querySelector('.jstate').textContent = n ? (n === 1 ? '1 device in' : n + ' devices in') : 'Waiting…';
    j.classList.toggle('in', n > 0);
    if (!joinSet) j.querySelector('img').src = '/qr.svg?to=' + encodeURIComponent('/play?team=' + i);
  });
  if (!joinSet) {
    joinSet = true;
    fetch('/api/info').then((r) => r.json()).then((info) => {
      el('joinurl').textContent = 'or type ' + info.origin.replace(/^https?:\/\//, '');
    }).catch(() => {});
  }
}

function renderIntro(st) {
  el('introKicker').textContent = st.tiebreak ? 'All square' : `Round ${st.round} of ${st.settings.rounds}`;
  el('introTitle').textContent = st.tiebreak ? 'Tiebreak' : 'Round ' + st.round;
  el('introBadge').textContent = st.mult === 2 ? 'Double points' : '';
  el('introBadge').classList.toggle('hide', st.mult !== 2);
}

function fit(text) { return text.length > 24 ? 'xlong' : text.length > 16 ? 'long' : ''; }

function renderBoard(st) {
  const board = el('board');
  const key = st.round + '|' + st.q.text + '|' + st.count;
  if (key !== boardKey) {
    boardKey = key;
    board.innerHTML = '';
    board.style.gridTemplateRows = `repeat(${Math.ceil(st.count / 2)}, 1fr)`;
    for (let i = 0; i < st.count; i++) {
      const t = document.createElement('div');
      t.className = 'tile';
      t.innerHTML = '<div class="inner"><div class="face front"><span class="num"></span></div>'
        + '<div class="face back"><span class="txt"></span><span class="pts"></span></div></div>';
      t.querySelector('.num').textContent = i + 1;
      board.appendChild(t);
    }
  }
  el('question').innerHTML = `<span>${esc(st.q.text)}</span>` + (st.q.src ? `<small>Scores from a real poll: ${esc(st.q.src)}</small>` : '');
  st.q.answers.forEach((a, i) => {
    const t = board.children[i];
    if (!a) { t.classList.remove('open', 'late'); return; }
    const txt = t.querySelector('.txt');
    txt.textContent = a.text;
    txt.className = 'txt ' + fit(a.text);
    t.querySelector('.pts').textContent = a.points;
    t.classList.toggle('late', a.by === 'end');
    t.classList.add('open');
  });
  const showStrikes = st.phase === 'play' || st.phase === 'steal' || (st.phase === 'roundEnd' && st.strikes > 0);
  el('strikes').classList.toggle('hide', !showStrikes);
  [...el('strikes').children].forEach((x, i) => x.classList.toggle('on', i < st.strikes));
  el('status').innerHTML = statusLine(st);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nm = (st, i) => `<b class="c${i}">${esc(st.teams[i].name)}</b>`;

function statusLine(st) {
  switch (st.phase) {
    case 'faceoff':
      if (st.turn == null) return 'Fastest finger! <b>Hit your buzzer</b>';
      return `${nm(st, st.turn)} to answer`;
    case 'decide': return `${nm(st, st.turn)} win the buzz · play or pass?`;
    case 'play': return `${nm(st, st.turn)} are playing`;
    case 'steal': return `${nm(st, st.turn)} can <b>steal</b> · one answer`;
    case 'roundEnd': return `${nm(st, st.roundWinner)} take <b>${st.roundPoints}</b> points`
      + (st.nextLabel && !st.auto ? `<small>Press “${esc(st.nextLabel)}” on your screen</small>` : '');
    default: return '';
  }
}

function renderOver(st) {
  const w = st.winner;
  el('overTitle').innerHTML = `${nm(st, w)} win!`;
  el('overScores').innerHTML = st.teams
    .map((t, i) => `<div class="os c${i}"><span>${esc(t.name)}</span><b>${t.score}</b></div>`).join('');
  el('overHint').innerHTML = `${nm(st, w)}: press <b>Play the final</b> on your screen to go for the jackpot`;
}

function renderFinal(st) {
  const f = st.final;
  const team = nm(st, f.team);
  el('fsub').innerHTML = `${team} · player ${f.player + 1} of 2`;
  const rows = el('frows');
  if (rows.children.length !== 5) {
    rows.innerHTML = Array.from({ length: 5 }, () => '<div class="frow"><div class="fq"></div>'
      + '<div class="fa"><span class="txt"></span><b></b></div><div class="fa"><span class="txt"></span><b></b></div></div>').join('');
  }
  [...rows.children].forEach((row, i) => {
    row.querySelector('.fq').textContent = f.qs ? f.qs[i] : 'Question ' + (i + 1);
    row.classList.toggle('cur', st.phase === 'finalRun' && f.cur === i);
    f.runs.forEach((r, p) => {
      const a = r.answers[i];
      const cell = row.children[p + 1];
      cell.classList.toggle('covered', !!a.hidden);
      cell.classList.toggle('shown', !!a.shown);
      cell.classList.toggle('zero', !!a.shown && !a.points);
      cell.querySelector('.txt').textContent = a.hidden ? '' : (a.text || (a.done && st.phase !== 'finalRun' ? '(no answer)' : ''));
      cell.querySelector('b').textContent = a.shown ? a.points : '';
    });
  });
  countTo(el('ftotal').firstElementChild, f.total);
  el('ftotal').lastElementChild.textContent = 'target ' + f.target;
  el('fbig').textContent = st.phase === 'finalRun' && f.qs ? f.qs[f.cur] : '';
  let msg = '';
  if (st.phase === 'finalIntro') msg = `${team}: choose two players. Five questions each against the clock. Score <b>${f.target}</b> between you to win the jackpot.`;
  else if (st.phase === 'finalReveal' && st.nextLabel && !st.auto) msg = `Press “${esc(st.nextLabel)}” on your screen`;
  else if (st.phase === 'finalReady' && f.player === 0) msg = `Player 1, you have <b>${f.seconds} seconds</b>. Player 2, out of the room! Press Start on your screen.`;
  else if (st.phase === 'finalReady') msg = `Player 2, you have <b>${f.seconds} seconds</b>. Same questions, and you can't repeat player 1's answers.`;
  else if (st.phase === 'finalReveal') msg = 'Let\'s see what the survey said…';
  else if (st.phase === 'finalDone') msg = f.win ? `<span class="jackpot">Jackpot! ${team} hit ${f.total}</span>` : `So close: ${f.total} of ${f.target}. Great effort, ${team}.`;
  el('fmsg').innerHTML = msg;
}

// ---------- sound and flashes for what just happened ----------
function effects(st) {
  const ev = st.event;
  switch (ev.kind) {
    case 'buzz': Snd.buzzIn(); flash(`<div class="buzzed t${ev.team}">${esc(st.teams[ev.team].name)}<small>buzzed first!</small></div>`, 1500); break;
    case 'correct': Snd.ding(); break;
    case 'wrong':
    case 'timeout':
      Snd.wrong();
      flash(`<div class="xs">${'<i>✕</i>'.repeat(ev.strikes || 1)}</div>${ev.kind === 'timeout' ? '<div class="xnote">Out of time</div>' : ''}`, 1300);
      break;
    case 'dupe': flash(`<div class="note">${ev.final ? 'Player 1 said that!' : 'Already up there!'}</div>`, 1200); break;
    case 'reveal': Snd.reveal(); break;
    case 'roundIntro': Snd.sting(); break;
    case 'question': Snd.blip(); break;
    case 'play': flash(`<div class="note">${esc(st.teams[ev.team].name)} will play</div>`, 1400); break;
    case 'pass': flash(`<div class="note">${esc(st.teams[ev.team].name)} pass it over</div>`, 1400); break;
    case 'gameOver': Snd.fanfare(); break;
    case 'finalGo': Snd.sting(); break;
    case 'finalIn': Snd.blip(); break;
    case 'finalStop': Snd.reveal(); break;
    case 'finalHit': Snd.ding(); break;
    case 'finalMiss': Snd.wrong(); break;
    case 'jackpot': Snd.ding(); setTimeout(Snd.fanfare, 500); break;
    default:
  }
  if (prev && prev.phase !== 'roundEnd' && st.phase === 'roundEnd') setTimeout(Snd.fanfare, 900);
}

let flashTimer = null;
function flash(html, ms) {
  const f = el('flash');
  f.innerHTML = html;
  f.classList.remove('show');
  void f.offsetWidth;
  f.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => f.classList.remove('show'), ms);
}

// ---------- the clock ----------
setInterval(() => {
  const main = el('timer');
  const fin = el('ftimer');
  const on = deadline != null && S;
  main.classList.toggle('hide', !on);
  fin.classList.toggle('hide', !on);
  if (!on) return;
  const left = Math.max(0, deadline - performance.now());
  const secs = Math.ceil(left / 1000);
  for (const t of [main, fin]) {
    t.firstElementChild.textContent = secs;
    t.style.setProperty('--p', timerTotal ? (left / (timerTotal * 1000)) * 100 : 0);
    t.classList.toggle('low', secs <= 5);
  }
  if (secs <= 5 && secs > 0 && secs !== lastTick) { lastTick = secs; Snd.tick(); }
}, 100);

// ---------- the control bar (move the mouse to show it) ----------
function renderControls(st) {
  const next = el('btnNext');
  next.textContent = st.nextLabel ? st.nextLabel + '  ▸' : '';
  next.classList.toggle('hide', !st.nextLabel);
  el('btnFinal').classList.toggle('hide', st.phase !== 'gameOver');
  el('btnSkip').classList.toggle('hide', !['roundIntro', 'faceoff', 'decide', 'play', 'steal'].includes(st.phase));
  el('btnNew').classList.toggle('hide', st.phase === 'lobby');
  if (document.activeElement !== el('setRounds')) el('setRounds').value = st.settings.rounds;
  if (document.activeElement !== el('setTimer')) el('setTimer').value = st.settings.timer;
  el('setAuto').checked = !!st.settings.auto;
}

el('btnNext').onclick = () => act('next');
el('btnFinal').onclick = () => act('final');
el('btnSkip').onclick = () => act('skip');
el('setRounds').onchange = (e) => { act('settings', { rounds: Number(e.target.value) }); e.target.blur(); };
el('setTimer').onchange = (e) => { act('settings', { timer: Number(e.target.value) }); e.target.blur(); };
el('setAuto').onchange = (e) => { act('settings', { auto: e.target.checked }); e.target.blur(); };
el('btnFull').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
};
let sure = null;
el('btnNew').onclick = () => {
  const b = el('btnNew');
  if (sure) { clearTimeout(sure); sure = null; b.textContent = 'New game'; act('newGame'); return; }
  b.textContent = 'Wipe the scores? Click again';
  sure = setTimeout(() => { sure = null; b.textContent = 'New game'; }, 3000);
};

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT' || e.repeat) return;
  if ((e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight') && S && S.nextLabel) { e.preventDefault(); act('next'); }
  if (e.key === 'f') el('btnFull').click();
});

let hideTimer = null;
function showControls() {
  document.body.classList.add('ctl');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => document.body.classList.remove('ctl'), 4000);
}
window.addEventListener('mousemove', showControls);
window.addEventListener('pointerdown', () => { showControls(); setTimeout(() => el('soundchip').classList.toggle('hide', Snd.ready()), 300); });
window.addEventListener('keydown', () => setTimeout(() => el('soundchip').classList.toggle('hide', Snd.ready()), 300));
showControls();
