'use strict';
/* Family Mind Readers - the big screen. */

const el = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const kact = (a, x) => act(a, Object.assign({ game: 'know' }, x || {}));
const names = (a) => (a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

const SCREEN = { lobby: 's-lobby', roundIntro: 's-intro', answer: 's-q', reveal: 's-q', gameOver: 's-over' };
const TITLE = { mum: 'Mum', dad: 'Dad', child: 'The kids' };
const WORD = { mum: 'Mum', dad: 'Dad', child: 'your child' };

let S = null;

const queue = makeQueue(render);
connect({ game: 'know', role: 'tv' }, (st) => queue.push(st));
// Opening this screen tells the families' devices which game is on.
fetch('/api/activate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game: 'know' }) }).catch(() => {});

function render(st) {
  S = st;
  document.body.dataset.phase = st.phase;
  document.querySelectorAll('.screen').forEach((sec) => sec.classList.toggle('on', sec.id === SCREEN[st.phase]));

  st.teams.forEach((t, i) => {
    const box = el('team' + i);
    box.querySelector('.tname').textContent = t.name;
    countTo(box.querySelector('.tscore'), t.score);
    box.classList.toggle('winner', st.phase === 'gameOver' && st.winner === i);
  });
  el('roundlabel').textContent = st.role ? `Round ${st.round + 1} of ${st.rounds.length} · ${TITLE[st.role]}` : '';
  el('qlabel').textContent = st.q ? `Question ${st.qn + 1} of ${st.settings.perRound}` : '';

  if (st.phase === 'lobby') renderLobby(st);
  if (st.phase === 'roundIntro') renderIntro(st);
  if (st.q && st.turns) renderQuestion(st);
  if (st.phase === 'gameOver') renderOver(st);
  renderControls(st);
  if (st._fresh) effects(st);
  else Sky.party(st.phase === 'gameOver');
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
    j.querySelector('.jfam').textContent = t.members.map((m) => m.name).join(' · ');
    j.classList.toggle('in', n > 0);
    if (!joinSet) j.querySelector('img').src = '/qr.svg?to=' + encodeURIComponent('/know/play?team=' + i);
  });
  if (!joinSet) {
    joinSet = true;
    fetch('/api/info').then((r) => r.json()).then((info) => {
      el('joinurl').textContent = 'or type ' + info.origin.replace(/^https?:\/\//, '');
    }).catch(() => {});
  }
}

function renderIntro(st) {
  el('introKicker').textContent = `Round ${st.round + 1} of ${st.rounds.length} · How well do you know…`;
  el('introTitle').textContent = st.role === 'child' ? 'Your kids?' : TITLE[st.role] + '?';
  const how = st.role === 'child'
    ? 'The kids answer in secret. Then the parents guess what they said.'
    : `${TITLE[st.role]} answers in secret. Then the kids guess what ${TITLE[st.role]} said.`;
  el('introHint').innerHTML = esc(how) + `<br>${st.settings.perRound} questions · 10 points for a match · the last one is worth 20`;
}

// The same question goes to both families, so the screen names the person
// only when both families have the same name in the hot seat.
function questionText(st) {
  const a = st.turns[0].subject;
  const b = st.turns[1].subject;
  return st.q.text.replace('{name}', a === b ? a : WORD[st.role]);
}

const shown = (st, v) => (st.q.type === 'mc' ? st.q.options[v] : v);
const fit = (text) => (text.length > 30 ? 'xlong' : text.length > 17 ? 'long' : '');

function card(node, label, state, text) {
  node.querySelector('small').textContent = label;
  const v = node.querySelector('.kval');
  v.textContent = text;
  v.className = 'kval ' + (state === 'shown' ? fit(text) : '');
  node.className = 'kcard ' + state;
}

function renderQuestion(st) {
  el('question').textContent = questionText(st);
  const o = el('kopts');
  if (st.q.type === 'mc') {
    o.className = '';
    o.innerHTML = st.q.options.map((t, i) => `<span class="kopt"><b>${'ABCD'[i]}</b>${esc(t)}</span>`).join('');
  } else {
    o.className = 'note';
    o.textContent = `Type your answer · worth ${st.points} points · the other family are the judges`;
  }

  const reveal = st.phase === 'reveal';
  st.turns.forEach((t, i) => {
    const box = el('fam' + i);
    box.querySelector('.khd b').textContent = st.teams[i].name;
    box.querySelector('.khd span').textContent = t.subject + ' is in the hot seat';
    const [said, guess] = box.querySelectorAll('.kcard');
    const who = t.guessers.length === 2 ? t.guessers.join(' & ') : names(t.guessers);

    if (reveal && t.shown >= 1) card(said, t.subject + ' said', 'shown', t.said == null ? 'No answer' : shown(st, t.said));
    else if (reveal) card(said, t.subject + ' said', 'covered', '?');
    else if (t.hasSaid) card(said, t.subject, 'locked', 'Locked in ✓');
    else card(said, t.subject, 'busy', 'Answering…');

    if (reveal && t.shown >= 2) card(guess, who + ' guessed', 'shown', t.guess == null ? 'No answer' : shown(st, t.guess));
    else if (reveal) card(guess, who + ' guessed', 'covered', '?');
    else if (t.hasGuess) card(guess, who, 'locked', 'Locked in ✓');
    else if (t.hasSaid) card(guess, who, 'busy', 'Guessing…');
    else card(guess, who, 'idle', 'Waiting');

    const res = box.querySelector('.kres');
    if (t.result === true) { res.className = 'kres hit'; res.textContent = `Match! +${t.points}`; }
    else if (t.result === false) { res.className = 'kres miss'; res.textContent = 'No match'; }
    else if (st.judging === 1 - i) { res.className = 'kres wait'; res.textContent = `${st.teams[1 - i].name} are judging…`; }
    else { res.className = 'kres'; res.textContent = ''; }
    box.classList.toggle('hit', t.result === true);
    box.classList.toggle('miss', t.result === false);
  });

  let s = '';
  if (st.phase === 'answer') s = 'In secret on your own device: answer first, then pass it on';
  else if (st.judging != null) s = `<b class="c${st.judging}">${esc(st.teams[st.judging].name)}</b>, you're the judges. Is that a match? Decide on your device`;
  else if (st.done && st.nextLabel) s = `Press <b>${esc(st.nextLabel)}</b> on a phone or iPad`;
  el('kstatus').innerHTML = '<span>' + s + '</span>';
}

function renderOver(st) {
  el('overTitle').textContent = st.winner === 'draw' ? "It's a draw!" : `${st.teams[st.winner].name} win!`;
  el('overScores').innerHTML = st.teams.map((t, i) => `<div class="os t${i}"><span>${esc(t.name)}</span><b>${t.score}</b></div>`).join('');
  el('overHint').textContent = st.winner === 'draw'
    ? 'Two families who know each other equally well. Press Play again to settle it'
    : 'The family who know each other best. Press Play again for a rematch';
}

// ---------- sounds for what just happened ----------
let partyTimer = null;
function effects(st) {
  const ev = st.event;
  clearTimeout(partyTimer);
  Sky.party(st.phase === 'gameOver');
  if (!ev) return;
  switch (ev.kind) {
    case 'roundIntro': Snd.sting(); break;
    case 'question': Snd.blip(); break;
    case 'lock': Snd.blip(); break;
    case 'said': Snd.reveal(); break;
    case 'judge': Snd.reveal(); break;
    case 'match':
      Snd.ding();
      Sky.party(true);
      partyTimer = setTimeout(() => Sky.party(S && S.phase === 'gameOver'), 1500);
      break;
    case 'miss': Snd.wrong(); break;
    case 'gameOver': Snd.fanfare(); break;
    default:
  }
}

// ---------- the control bar (move the mouse to show it) ----------
function renderControls(st) {
  const next = el('btnNext');
  next.textContent = st.nextLabel ? st.nextLabel + '  ▸' : '';
  next.classList.toggle('hide', !st.nextLabel);
  el('btnForce').classList.toggle('hide', st.phase !== 'answer');
  el('btnSkip').classList.toggle('hide', st.phase !== 'answer');
  [0, 1].forEach((i) => {
    const b = el('btnFlip' + i);
    const t = st.phase === 'reveal' && st.turns ? st.turns[i] : null;
    const on = !!t && t.result != null;
    b.classList.toggle('hide', !on);
    if (on) b.textContent = `${st.teams[i].name}: change to ${t.result ? 'no match' : 'a match'}`;
  });
  el('btnNew').classList.toggle('hide', st.phase === 'lobby');
  el('lblPer').classList.toggle('hide', st.phase !== 'lobby');
  if (document.activeElement !== el('setPer')) el('setPer').value = st.settings.perRound;
  el('setAuto').checked = !!st.settings.auto;
}

const seen = () => (S && S.event ? S.event.id : 0);
el('btnNext').onclick = () => kact('next', { at: seen() });
el('btnForce').onclick = () => kact('force');
el('btnSkip').onclick = () => kact('skip');
el('btnFlip0').onclick = () => kact('flip', { team: 0 });
el('btnFlip1').onclick = () => kact('flip', { team: 1 });
el('setPer').onchange = (e) => { kact('settings', { perRound: Number(e.target.value) }); e.target.blur(); };
el('setAuto').onchange = (e) => { kact('settings', { auto: e.target.checked }); e.target.blur(); };
el('btnFull').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
};
let sure = null;
el('btnNew').onclick = () => {
  const b = el('btnNew');
  if (sure) { clearTimeout(sure); sure = null; b.textContent = 'New game'; kact('newGame'); return; }
  b.textContent = 'Wipe the scores? Click again';
  sure = setTimeout(() => { sure = null; b.textContent = 'New game'; }, 3000);
};

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT' || e.repeat) return;
  if ((e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight') && S && S.nextLabel) { e.preventDefault(); kact('next', { at: seen() }); }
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
