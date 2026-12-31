'use strict';
/* Shared by the family-device pages of Scribble Rush and Countdown Clash:
   which family, score bar, joining, Next button, final scores. */

const params = new URLSearchParams(location.search);
const TEAM = params.get('team') === '0' ? 0 : params.get('team') === '1' ? 1 : null;
const view = document.getElementById('view');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let S = null;
let gact = null;

function set(id, html) { const n = document.getElementById(id); if (n) n.innerHTML = html; }

// opts: path, lobbyHint, viewKey(st), HTML{...}, wire(k, st), fill(k, st), mid(st), events
function playStart(game, opts) {
  gact = (a, x) => act(a, Object.assign({ game, team: TEAM }, x || {}));
  if (TEAM != null) document.body.classList.add('me' + TEAM);
  let key = '';

  const BASE = {
    choose: () => `<h2>Which family are you?</h2><div class="pick"><a class="big t0" href="${opts.path}?team=0"></a><a class="big t1" href="${opts.path}?team=1"></a></div>`,
    lobby: () => '<p class="kick">You\'re in!</p><h2>Your team name</h2>'
      + '<input id="nm" maxlength="22" autocomplete="off" autocapitalize="words" enterkeyhint="done">'
      + `<p class="wait">${opts.lobbyHint}</p><p class="wait">When both families are in, press Start below.</p>`,
    over: () => '<h2 id="ovmsg"></h2><p class="wait" id="ovsub"></p>',
  };

  function render(st) {
    if (followGame(st, game, TEAM)) return;
    S = st;
    st.teams.forEach((t, i) => {
      const sc = document.getElementById('sc' + i);
      sc.querySelector('span').textContent = t.name;
      sc.querySelector('b').textContent = t.score;
      sc.classList.toggle('mine', i === TEAM);
    });
    document.getElementById('barmid').textContent = opts.mid ? opts.mid(st) : '';

    const k = TEAM == null ? 'choose' : st.phase === 'lobby' ? 'lobby' : st.phase === 'gameOver' ? 'over' : opts.viewKey(st);
    if (k !== key) {
      key = k;
      view.innerHTML = (BASE[k] || opts.HTML[k])(st);
      view.dataset.view = k;
      if (k === 'lobby') {
        const nm = document.getElementById('nm');
        nm.value = st.teams[TEAM].name;
        let t = null;
        nm.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => gact('name', { name: nm.value }), 400); });
      } else if (!BASE[k] && opts.wire) opts.wire(k, st);
    }
    if (k === 'choose') view.querySelectorAll('.pick a').forEach((a, i) => { a.textContent = st.teams[i].name; });
    if (k === 'lobby') { const nm = document.getElementById('nm'); if (document.activeElement !== nm) nm.value = st.teams[TEAM].name; }
    if (k === 'over') {
      const them = esc(st.teams[1 - TEAM].name);
      set('ovmsg', st.winner === 'draw' ? "It's a draw!" : st.winner === TEAM ? 'You win!' : `${them} win`);
      set('ovsub', `${esc(st.teams[0].name)} ${st.teams[0].score} · ${st.teams[1].score} ${esc(st.teams[1].name)}`);
    }
    if (!BASE[k] && opts.fill) opts.fill(k, st);

    const nb = document.getElementById('nextbtn');
    const showNext = TEAM != null && !!st.nextLabel;
    nb.classList.toggle('hide', !showNext);
    if (showNext) nb.textContent = st.nextLabel;
    document.getElementById('newbtn').classList.toggle('hide', !(TEAM != null && st.phase === 'gameOver'));
  }

  const queue = makeQueue(render);
  connect(TEAM == null ? { game, role: 'team' } : { game, role: 'team', team: TEAM }, (st) => queue.push(st), opts.events);

  // Stop the screen going to sleep mid-game where the device allows it.
  let lock = null;
  async function stayAwake() {
    try { if (navigator.wakeLock && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch (e) { /* not allowed */ }
  }
  document.addEventListener('pointerdown', stayAwake);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) stayAwake(); });

  const nextBtn = document.getElementById('nextbtn');
  nextBtn.addEventListener('click', () => {
    if (nextBtn.dataset.busy) return;
    nextBtn.dataset.busy = '1';
    setTimeout(() => { delete nextBtn.dataset.busy; }, 900);
    gact('next', { at: S && S.event ? S.event.id : 0 });
  });
  let sure = null;
  document.getElementById('newbtn').addEventListener('click', () => {
    const b = document.getElementById('newbtn');
    if (sure) { clearTimeout(sure); sure = null; b.textContent = 'Back to the start'; gact('newGame'); return; }
    b.textContent = 'Wipe the scores? Tap again';
    sure = setTimeout(() => { sure = null; b.textContent = 'Back to the start'; }, 3000);
  });
}
