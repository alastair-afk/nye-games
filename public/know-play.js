'use strict';
/* Family Mind Readers - a family's iPad or phone.
   One device per family: the person in the hot seat answers in secret,
   then hands it to the people guessing. */

const params = new URLSearchParams(location.search);
const TEAM = params.get('team') === '0' ? 0 : params.get('team') === '1' ? 1 : null;
const view = document.getElementById('view');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const names = (a) => (a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const kact = (a, x) => act(a, Object.assign({ game: 'know', team: TEAM }, x || {}));
const TITLE = { mum: 'Mum', dad: 'Dad', child: 'your kids' };
const ROLES = [['mum', 'Mum'], ['dad', 'Dad'], ['child', 'Child']];

let S = null;
let key = '';
let readyFor = '';   // the question the guessers have said they're ready for
let members = [];    // the family list as shown in the lobby
let memberJson = '';

if (TEAM != null) document.body.classList.add('me' + TEAM);

const queue = makeQueue(render);
connect(TEAM == null ? { game: 'know', role: 'team' } : { game: 'know', role: 'team', team: TEAM }, (st) => queue.push(st));

// Stop the screen going to sleep mid-game where the device allows it.
let lock = null;
async function stayAwake() {
  try { if (navigator.wakeLock && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch (e) { /* not allowed */ }
}
document.addEventListener('pointerdown', stayAwake);
document.addEventListener('visibilitychange', () => { if (!document.hidden) stayAwake(); });

const qid = (st) => st.round + '.' + st.qn + '.' + (st.q ? st.q.text : '');
const shown = (st, v) => (v == null ? 'No answer' : st.q.type === 'mc' ? st.q.options[v] : v);
const question = (st, team) => st.q.text.replace('{name}', st.turns[team].subject);

function viewKey(st) {
  if (TEAM == null) return 'choose';
  if (st.phase === 'lobby') return 'lobby';
  if (st.phase === 'roundIntro') return 'intro';
  if (st.phase === 'gameOver') return 'over';
  if (!st.turns) return 'intro';
  const t = st.turns[TEAM];
  if (st.phase === 'answer') {
    if (!t.hasSaid) return 'say';
    if (!t.hasGuess) return readyFor === qid(st) ? 'guess' : 'handover';
    return 'locked';
  }
  return st.judging === TEAM ? 'judge' : 'watch';
}

// The question with its four buttons, or a box to type in.
function ask(st) {
  if (st.q.type === 'mc') {
    return '<div class="opts">' + st.q.options.map((o, i) => `<button class="big opt" data-v="${i}">${esc(o)}</button>`).join('') + '</div>';
  }
  return '<form id="of"><input id="oin" maxlength="40" placeholder="Type your answer" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="send">'
    + '<button class="big go">Lock it in</button></form>';
}

const REDO = '<button class="link" id="redo">Pressed the wrong thing? Start this question again</button>';

const HTML = {
  choose: () => '<h2>Which family are you?</h2><div class="pick"><a class="big t0" href="/know/play?team=0"></a><a class="big t1" href="/know/play?team=1"></a></div>',
  lobby: () => '<p class="kick">You\'re in!</p><h2>Your family</h2>'
    + '<input id="nm" maxlength="22" autocomplete="off" autocapitalize="words" enterkeyhint="done">'
    + '<p class="wait">Who\'s playing? Change anything that\'s wrong.</p><div id="mem"></div>'
    + '<button class="link" id="addm">+ Add someone</button>'
    + '<p class="wait" id="lobmsg">When both families are in, press Start below.</p>',
  intro: (st) => `<p class="kick">Round ${st.round + 1} of ${st.rounds.length}</p><h2>How well do you know ${TITLE[st.role] || ''}?</h2>`
    + '<p class="wait">Watch the big screen. The first question is coming up.</p>',
  say: (st) => {
    const t = st.turns[TEAM];
    return `<p class="kick secret">For ${esc(t.subject)}'s eyes only</p><p class="q">${esc(question(st, TEAM))}</p>`
      + `<p class="wait">${esc(t.subject)}, be honest! Don't let ${esc(names(t.guessers))} see.</p>` + ask(st);
  },
  handover: (st) => {
    const t = st.turns[TEAM];
    const who = esc(names(t.guessers));
    return `<h2>Locked in!</h2><p class="wait">Now pass this to <b>${who}</b>.<br>No hints, ${esc(t.subject)}!</p>`
      + `<button class="big go" id="rdy">${t.guessers.length > 1 ? "We're" : "I'm"} ${who}. Ready!</button>` + REDO;
  },
  guess: (st) => {
    const t = st.turns[TEAM];
    return `<p class="kick">${esc(names(t.guessers))}: what did ${esc(t.subject)} say?</p><p class="q">${esc(question(st, TEAM))}</p>` + ask(st);
  },
  locked: () => '<h2>All locked in!</h2><p class="wait" id="lw"></p>' + REDO,
  watch: () => '<div id="wbody"></div>',
  judge: () => '<p class="kick">You\'re the judges!</p><h2>Is that a match?</h2><div id="jbody"></div>'
    + '<p class="wait">Be fair. They judge you too!</p>'
    + '<div class="pick"><button class="big go" data-ok="1">Match</button><button class="big alt" data-ok="0">No match</button></div>',
  over: () => '<h2 id="ovmsg"></h2><p class="wait" id="ovsub"></p>',
};

function wire(k, st) {
  if (k === 'lobby') {
    const nm = document.getElementById('nm');
    nm.value = st.teams[TEAM].name;
    let t = null;
    nm.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => kact('name', { name: nm.value }), 400); });
    memberJson = '';
    wireMembers();
  }
  if (k === 'say' || k === 'guess') {
    const what = k === 'say' ? 'said' : 'guess';
    let sent = false;
    const send = (value) => {
      if (sent) return;
      sent = true;
      Snd.blip();
      view.querySelectorAll('.opt').forEach((b) => { b.disabled = true; });
      kact(what, { value });
      setTimeout(() => { sent = false; view.querySelectorAll('.opt').forEach((b) => { b.disabled = false; }); }, 2500);
    };
    view.querySelectorAll('.opt').forEach((b) => b.addEventListener('click', () => send(Number(b.dataset.v))));
    const form = document.getElementById('of');
    if (form) {
      const input = document.getElementById('oin');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        input.blur();
        send(text);
      });
      setTimeout(() => input.focus(), 50);
    }
  }
  if (k === 'handover') {
    document.getElementById('rdy').onclick = () => { readyFor = qid(S); S._fresh = false; render(S); };
  }
  if (k === 'handover' || k === 'locked') {
    const b = document.getElementById('redo');
    let armed = null;
    b.onclick = () => {
      if (armed) { clearTimeout(armed); kact('redo'); return; }
      b.textContent = 'Sure? Tap again and you both answer this one again';
      armed = setTimeout(() => { armed = null; b.textContent = 'Pressed the wrong thing? Start this question again'; }, 3000);
    };
  }
  if (k === 'judge') {
    view.querySelectorAll('[data-ok]').forEach((b) => { b.onclick = () => kact('judge', { ok: b.dataset.ok === '1' }); });
  }
}

// ---------- the family list in the lobby ----------
function drawMembers() {
  const mem = document.getElementById('mem');
  if (!mem) return;
  mem.innerHTML = members.map((m, i) => `<div class="mrow"><input data-i="${i}" maxlength="14" value="${esc(m.name)}" placeholder="Name" autocomplete="off" autocapitalize="words">`
    + `<select data-i="${i}">${ROLES.map(([v, label]) => `<option value="${v}"${m.role === v ? ' selected' : ''}>${label}</option>`).join('')}</select>`
    + `<button data-i="${i}" aria-label="Remove ${esc(m.name)}">✕</button></div>`).join('');
}

function syncMembers() {
  const mem = document.getElementById('mem');
  if (!mem || !S || TEAM == null) return;
  const js = JSON.stringify(S.teams[TEAM].members);
  if (js === memberJson || mem.contains(document.activeElement)) return;
  memberJson = js;
  members = JSON.parse(js);
  drawMembers();
}

function wireMembers() {
  const mem = document.getElementById('mem');
  let t = null;
  const send = (ms) => { clearTimeout(t); t = setTimeout(() => kact('members', { members }), ms); };
  mem.addEventListener('input', (e) => {
    const i = Number(e.target.dataset.i);
    if (e.target.tagName === 'INPUT' && members[i]) { members[i].name = e.target.value; send(500); }
  });
  mem.addEventListener('change', (e) => {
    const i = Number(e.target.dataset.i);
    if (e.target.tagName === 'SELECT' && members[i]) { members[i].role = e.target.value; e.target.blur(); send(0); }
  });
  mem.addEventListener('click', (e) => {
    const i = Number(e.target.dataset.i);
    if (e.target.tagName !== 'BUTTON' || !members[i] || members.length <= 2) return;
    members.splice(i, 1);
    drawMembers();
    send(0);
  });
  mem.addEventListener('focusout', () => setTimeout(syncMembers, 700));
  document.getElementById('addm').onclick = () => {
    if (members.length >= 8) return;
    members.push({ name: '', role: 'child' });
    drawMembers();
    const inputs = mem.querySelectorAll('input');
    inputs[inputs.length - 1].focus();
  };
}

function set(id, html) { const n = document.getElementById(id); if (n) n.innerHTML = html; }

function resultCard(st, i) {
  const t = st.turns[i];
  let out = '';
  let cls = '';
  if (t.result === true) { out = `Match! +${t.points}`; cls = 'hit'; }
  else if (t.result === false) { out = 'No match'; cls = 'miss'; }
  else if (st.judging === 1 - i) out = `${esc(st.teams[1 - i].name)} are judging…`;
  const said = t.shown >= 1 ? `<i>${esc(shown(st, t.said))}</i>` : '<i class="q">?</i>';
  const guess = t.shown >= 2 ? `<i>${esc(shown(st, t.guess))}</i>` : '<i class="q">?</i>';
  return `<div class="res t${i} ${cls}"><b>${esc(st.teams[i].name)}</b>`
    + `<span>${esc(t.subject)} said ${said}</span><span>${esc(names(t.guessers))} guessed ${guess}</span><em>${out}</em></div>`;
}

function render(st) {
  // The big screen has moved to the other game: follow it.
  if (followGame(st, 'know', TEAM)) return;
  S = st;

  st.teams.forEach((t, i) => {
    const sc = document.getElementById('sc' + i);
    sc.querySelector('span').textContent = t.name;
    sc.querySelector('b').textContent = t.score;
    sc.classList.toggle('mine', i === TEAM);
  });
  document.getElementById('barmid').textContent = st.q ? `Q${st.qn + 1} of ${st.settings.perRound}` : '';

  let k = viewKey(st);
  if (k === 'say') readyFor = '';
  k = viewKey(st);
  const full = k + '|' + (st.q ? qid(st) : st.round);
  if (full !== key) {
    key = full;
    view.innerHTML = HTML[k](st);
    view.dataset.view = k;
    wire(k, st);
  }

  if (k === 'choose') view.querySelectorAll('.pick a').forEach((a, i) => { a.textContent = st.teams[i].name; });
  if (k === 'lobby') {
    const nm = document.getElementById('nm');
    if (document.activeElement !== nm) nm.value = st.teams[TEAM].name;
    syncMembers();
    if (st.event && st.event.kind === 'needMembers') set('lobmsg', 'Each family needs someone to answer and someone to guess. Check both lists.');
  }
  if (k === 'locked') {
    const them = st.turns[1 - TEAM];
    set('lw', them.hasSaid && them.hasGuess ? 'Watch the big screen!' : `Waiting for ${esc(st.teams[1 - TEAM].name)}…`);
  }
  if (k === 'watch') {
    set('wbody', `<p class="q">${esc(question(st, TEAM))}</p>` + resultCard(st, TEAM) + resultCard(st, 1 - TEAM));
  }
  if (k === 'judge') {
    const t = st.turns[1 - TEAM];
    set('jbody', `<div class="vs"><div><small>${esc(t.subject)} said</small><b>${esc(shown(st, t.said))}</b></div>`
      + `<div><small>${esc(names(t.guessers))} guessed</small><b>${esc(shown(st, t.guess))}</b></div></div>`);
  }
  if (k === 'over') {
    const them = esc(st.teams[1 - TEAM].name);
    set('ovmsg', st.winner === 'draw' ? "It's a draw!" : st.winner === TEAM ? 'You win!' : `${them} win`);
    set('ovsub', `${esc(st.teams[0].name)} ${st.teams[0].score} · ${st.teams[1].score} ${esc(st.teams[1].name)}`);
  }

  // Buttons that move the game on, so nobody has to walk to the laptop.
  const nb = document.getElementById('nextbtn');
  const showNext = TEAM != null && !!st.nextLabel && !st.auto;
  nb.classList.toggle('hide', !showNext);
  if (showNext) nb.textContent = st.nextLabel;
  document.getElementById('newbtn').classList.toggle('hide', !(TEAM != null && st.phase === 'gameOver'));

  // A little sound for our own result.
  const ev = st.event;
  if (ev && st._fresh && ev.team === TEAM) {
    if (ev.kind === 'match') Snd.ding();
    if (ev.kind === 'miss') Snd.wrong();
  }
}

const nextBtn = document.getElementById('nextbtn');
nextBtn.addEventListener('click', () => {
  if (nextBtn.dataset.busy) return;
  nextBtn.dataset.busy = '1';
  setTimeout(() => { delete nextBtn.dataset.busy; }, 900);
  kact('next', { at: S && S.event ? S.event.id : 0 });
});
let sure = null;
document.getElementById('newbtn').addEventListener('click', () => {
  const b = document.getElementById('newbtn');
  if (sure) { clearTimeout(sure); sure = null; b.textContent = 'Back to the start'; kact('newGame'); return; }
  b.textContent = 'Wipe the scores? Tap again';
  sure = setTimeout(() => { sure = null; b.textContent = 'Back to the start'; }, 3000);
});
