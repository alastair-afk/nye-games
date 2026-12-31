'use strict';
/* A team's iPad or phone: buzzer, answer box, play-or-pass. */

const params = new URLSearchParams(location.search);
const TEAM = params.get('team') === '0' ? 0 : params.get('team') === '1' ? 1 : null;
const view = document.getElementById('view');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let S = null;
let key = '';
let deadline = null;
let pending = false;

if (TEAM != null) document.body.classList.add('me' + TEAM);

const queue = makeQueue(render, (st) => {
  const ev = st.event;
  return ev && ev.text && (ev.kind === 'correct' || ev.kind === 'wrong') ? 1300 : 0;
});
connect(TEAM == null ? { role: 'team' } : { role: 'team', team: TEAM }, (st) => queue.push(st));

// Stop the screen going to sleep mid-game where the device allows it.
let lock = null;
async function stayAwake() {
  try { if (navigator.wakeLock && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch (e) { /* not allowed */ }
}
document.addEventListener('pointerdown', stayAwake);
document.addEventListener('visibilitychange', () => { if (!document.hidden) stayAwake(); });

function viewKey(st) {
  if (TEAM == null) return 'choose';
  const f = st.final;
  switch (st.phase) {
    case 'lobby': return 'lobby';
    case 'roundIntro': return 'intro';
    case 'faceoff': return st.turn == null ? 'buzz' : st.turn === TEAM ? 'answer' : 'wait';
    case 'decide': return st.turn === TEAM ? 'decide' : 'wait';
    case 'play':
    case 'steal': return st.turn === TEAM ? 'answer' : 'wait';
    case 'roundEnd': return 'roundEnd';
    case 'gameOver': return 'over';
    default:
      if (!f || f.team !== TEAM) return 'fwatch';
      if (st.phase === 'finalReady') return 'fready';
      if (st.phase === 'finalRun') return 'frun';
      return 'fwatch';
  }
}

const HTML = {
  choose: () => '<h2>Which team are you?</h2><div class="pick"><a class="big t0" href="/play?team=0"></a><a class="big t1" href="/play?team=1"></a></div>',
  lobby: () => '<p class="kick">You\'re in!</p><h2>Your team name</h2>'
    + '<input id="nm" maxlength="22" autocomplete="off" autocapitalize="words" enterkeyhint="done">'
    + '<p class="wait">When both teams are in, press Start below.</p>',
  intro: () => '<p class="kick" id="rk"></p><h2>Get ready…</h2><p class="wait">The question is coming up. Fastest finger gets first go.</p>',
  buzz: () => '<p class="q" id="q"></p><button id="buzz" class="buzzer">BUZZ</button><p class="wait">Know one? Hit it first!</p>',
  answer: () => '<p class="q" id="q"></p><p class="kick" id="prompt"></p>'
    + '<form id="af"><input id="ans" maxlength="60" placeholder="Type your answer" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send">'
    + '<button class="big go">Lock it in</button></form>'
    + '<div class="row"><div id="xs" class="xs"><i>✕</i><i>✕</i><i>✕</i></div><div id="clock" class="clock"></div></div><p id="fb" class="fb"></p>',
  wait: () => '<p class="q" id="q"></p><h2 id="wmsg"></h2><p id="fb" class="fb"></p>',
  decide: () => '<p class="q" id="q"></p><h2>You won the buzz!</h2><p class="wait">Play the board yourselves, or pass it to the other team?</p>'
    + '<div class="pick"><button class="big go" data-c="play">Play</button><button class="big alt" data-c="pass">Pass</button></div>',
  roundEnd: () => '<h2 id="remsg"></h2><p class="wait">Watch the big screen for the answers nobody found.</p>',
  over: () => '<h2 id="ovmsg"></h2><p class="wait" id="ovsub"></p>',
  fwatch: () => '<p class="kick">Midnight Dash</p><h2 id="fwmsg"></h2><p class="wait">Eyes on the big screen.</p>',
  fready: () => '<p class="kick">Midnight Dash</p><h2 id="frtitle"></h2><p class="wait" id="frsub"></p><button id="fgo" class="big go">Start the clock</button>',
  frun: () => '<div class="row"><div id="dots" class="dots"><i></i><i></i><i></i><i></i><i></i></div><div id="clock" class="clock"></div></div>'
    + '<p class="q" id="fq"></p>'
    + '<form id="ff"><input id="fans" maxlength="60" placeholder="Type your answer" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send">'
    + '<div class="pick"><button class="big go">Send</button><button type="button" class="big alt" id="fpass">Pass</button></div></form><p id="fb" class="fb"></p>',
};

function wire(k) {
  if (k === 'lobby') {
    const nm = document.getElementById('nm');
    nm.value = S.teams[TEAM].name;
    let t = null;
    nm.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => act('name', { team: TEAM, name: nm.value }), 400); });
  }
  if (k === 'buzz') {
    const b = document.getElementById('buzz');
    const hit = (e) => { e.preventDefault(); if (b.disabled) return; b.disabled = true; b.classList.add('hit'); Snd.buzzIn(); act('buzz', { team: TEAM }); setTimeout(() => { b.disabled = false; }, 1500); };
    b.addEventListener('pointerdown', hit);
    b.addEventListener('click', hit);
  }
  if (k === 'answer') {
    const form = document.getElementById('af');
    const input = document.getElementById('ans');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || pending) return;
      pending = true;
      input.value = '';
      document.getElementById('fb').textContent = '“' + text + '”…';
      document.getElementById('fb').className = 'fb';
      act('answer', { team: TEAM, text });
      setTimeout(() => { pending = false; }, 4000);
      input.focus();
    });
    setTimeout(() => input.focus(), 50);
  }
  if (k === 'decide') {
    view.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => act('decide', { team: TEAM, choice: b.dataset.c }); });
  }
  if (k === 'fready') document.getElementById('fgo').onclick = () => act('finalGo', { team: TEAM });
  if (k === 'frun') {
    const form = document.getElementById('ff');
    const input = document.getElementById('fans');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      act('finalAnswer', { team: TEAM, text });
      input.focus();
    });
    document.getElementById('fpass').onclick = () => { input.value = ''; act('finalPass', { team: TEAM }); input.focus(); };
    setTimeout(() => input.focus(), 50);
  }
}

function set(id, html) { const n = document.getElementById(id); if (n) n.innerHTML = html; }

function render(st) {
  // The big screen has moved to the other game: follow it.
  if (followGame(st, 'showdown', TEAM)) return;
  S = st;
  pending = false;
  const other = TEAM == null ? null : 1 - TEAM;
  const them = other == null ? '' : esc(st.teams[other].name);

  st.teams.forEach((t, i) => {
    const sc = document.getElementById('sc' + i);
    sc.querySelector('span').textContent = t.name;
    sc.querySelector('b').textContent = t.score;
    sc.classList.toggle('mine', i === TEAM);
  });
  document.getElementById('barmid').textContent = st.round && !st.final
    ? (st.tiebreak ? 'Tiebreak' : 'Round ' + st.round) + (st.mult === 2 ? ' ×2' : '') : '';

  const k = viewKey(st);
  if (k !== key) {
    key = k;
    view.innerHTML = HTML[k]();
    view.dataset.view = k;
    wire(k);
  }
  deadline = deadlineOf(st);

  if (k === 'choose') view.querySelectorAll('.pick a').forEach((a, i) => { a.textContent = st.teams[i].name; });
  if (k === 'lobby') { const nm = document.getElementById('nm'); if (document.activeElement !== nm) nm.value = st.teams[TEAM].name; }
  if (k === 'intro') set('rk', st.tiebreak ? 'Tiebreak' : `Round ${st.round} of ${st.settings.rounds}` + (st.mult === 2 ? ' · double points' : ''));
  if (st.q) set('q', esc(st.q.text));

  if (k === 'answer') {
    let p = 'Your answer';
    if (st.phase === 'faceoff') p = st.event && st.event.kind === 'buzz' ? 'You buzzed first! What\'s your answer?' : 'Your turn. Can you beat them?';
    if (st.phase === 'steal') p = 'STEAL! One answer to take the pot';
    if (st.phase === 'play') p = `Keep going · ${st.pot} in the pot`;
    set('prompt', p);
    const xs = document.getElementById('xs');
    xs.classList.toggle('hide', st.phase !== 'play');
    [...xs.children].forEach((x, i) => x.classList.toggle('on', i < st.strikes));
  }
  if (k === 'wait') {
    let m = 'Hold tight…';
    if (st.phase === 'faceoff') m = `${them} buzzed first`;
    if (st.phase === 'decide') m = `${them} are choosing: play or pass`;
    if (st.phase === 'play') m = `${them} are playing. Three strikes and you can steal!`;
    if (st.phase === 'steal') m = `${them} are trying to steal…`;
    set('wmsg', m);
  }
  if (k === 'roundEnd') {
    set('remsg', st.roundWinner === TEAM ? `You win ${st.roundPoints} points!` : `${them} take ${st.roundPoints} points`);
  }
  if (k === 'over') {
    set('ovmsg', st.winner === TEAM ? 'You win!' : `${them} win`);
    set('ovsub', `${esc(st.teams[0].name)} ${st.teams[0].score} · ${st.teams[1].score} ${esc(st.teams[1].name)}`);
  }
  const f = st.final;
  if (k === 'fwatch') {
    let m = f.team === TEAM ? 'Your team is in the final!' : `${them} are playing the final`;
    if (st.phase === 'finalDone') m = f.win ? (f.team === TEAM ? 'JACKPOT! You did it!' : `${them} hit the jackpot`) : `${f.total} of ${f.target}. So close!`;
    else if (f.team === TEAM && st.phase === 'finalReveal') m = `Player ${f.player + 1}'s answers are coming up…`;
    else if (f.team === TEAM && st.phase === 'finalIntro') m = 'You\'re in the final! Choose your two players';
    set('fwmsg', m);
  }
  if (k === 'fready') {
    set('frtitle', `Player ${f.player + 1}, ready?`);
    set('frsub', f.player === 0
      ? `Five quick questions, ${f.seconds} seconds. Type the most popular answer you can think of. Player 2 should leave the room!`
      : `Same five questions, ${f.seconds} seconds. If you give the same answer as player 1 you'll have to try another.`);
  }
  if (k === 'frun') {
    set('fq', esc(f.qs[f.cur]));
    [...document.getElementById('dots').children].forEach((d, i) => {
      d.classList.toggle('done', f.runs[f.player].answers[i].done);
      d.classList.toggle('cur', i === f.cur);
    });
  }

  // Buttons that move the game on, so nobody has to walk to the laptop.
  const nb = document.getElementById('nextbtn');
  const showNext = TEAM != null && !!st.nextLabel && !st.auto && st.phase !== 'finalReady'
    && (!st.final || st.final.team === TEAM);
  nb.classList.toggle('hide', !showNext);
  if (showNext) nb.textContent = st.nextLabel;
  document.getElementById('finalbtn').classList.toggle('hide', !(st.phase === 'gameOver' && st.winner === TEAM));
  document.getElementById('newbtn').classList.toggle('hide', !(TEAM != null && ['gameOver', 'finalDone'].includes(st.phase)));

  // What just happened to our own guess.
  const fb = document.getElementById('fb');
  const ev = st.event;
  if (fb && ev && st._fresh) {
    let msg = '';
    let cls = '';
    const mine = ev.team === TEAM;
    if (ev.kind === 'correct') { msg = `✓ ${st.q.answers[ev.idx].text} · ${ev.points}`; cls = 'good'; if (mine) Snd.ding(); }
    else if (ev.kind === 'wrong') { msg = `✕ “${ev.text || 'No answer'}” isn't up there`; cls = 'bad'; if (mine) Snd.wrong(); }
    else if (ev.kind === 'timeout') { msg = '✕ Out of time!'; cls = 'bad'; if (mine) Snd.wrong(); }
    else if (ev.kind === 'dupe' && mine) { msg = ev.final ? 'Player 1 said that. Try another!' : 'Already on the board. Try another!'; cls = 'bad'; Snd.wrong(); }
    if (msg) { fb.textContent = (mine ? '' : st.teams[ev.team].name + ': ') + msg; fb.className = 'fb ' + cls; }
  }
}

function once(btn, fn) {
  btn.addEventListener('click', () => {
    if (btn.dataset.busy) return;
    btn.dataset.busy = '1';
    setTimeout(() => { delete btn.dataset.busy; }, 900);
    fn();
  });
}
once(document.getElementById('nextbtn'), () => act('next'));
once(document.getElementById('finalbtn'), () => act('final'));
let sure = null;
document.getElementById('newbtn').addEventListener('click', () => {
  const b = document.getElementById('newbtn');
  if (sure) { clearTimeout(sure); sure = null; b.textContent = 'New game'; act('newGame'); return; }
  b.textContent = 'Wipe the scores? Tap again';
  sure = setTimeout(() => { sure = null; b.textContent = 'New game'; }, 3000);
});

setInterval(() => {
  const c = document.getElementById('clock');
  if (!c) return;
  if (deadline == null) { c.textContent = ''; return; }
  const secs = Math.ceil(Math.max(0, deadline - performance.now()) / 1000);
  c.textContent = secs;
  c.classList.toggle('low', secs <= 5);
}, 200);
