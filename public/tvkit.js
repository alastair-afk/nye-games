'use strict';
/* Shared by the big-screen pages of Scribble Rush and Countdown Clash:
   score bar, join screen, final scores, control bar. */

const el = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let S = null;
let gact = null;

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

// A round clock: how much is left of how much.
function ring(node, leftMs, totalSec) {
  const secs = Math.ceil(leftMs / 1000);
  node.firstElementChild.textContent = secs;
  node.style.setProperty('--p', totalSec ? (leftMs / (totalSec * 1000)) * 100 : 0);
  node.classList.toggle('low', secs <= 5);
  return secs;
}

function tvStart(game, screens, renderGame, events) {
  gact = (a, x) => act(a, Object.assign({ game }, x || {}));
  const seen = () => (S && S.event ? S.event.id : 0);
  let joinSet = false;

  function render(st) {
    S = st;
    document.body.dataset.phase = st.phase;
    document.querySelectorAll('.screen').forEach((sec) => sec.classList.toggle('on', sec.id === screens[st.phase]));
    st.teams.forEach((t, i) => {
      const box = el('team' + i);
      box.querySelector('.tname').textContent = t.name;
      countTo(box.querySelector('.tscore'), t.score);
      box.classList.toggle('winner', st.phase === 'gameOver' && st.winner === i);
    });

    if (st.phase === 'lobby') {
      st.teams.forEach((t, i) => {
        const j = el('join' + i);
        j.querySelector('.jname').textContent = t.name;
        const n = st.presence ? st.presence.teams[i] : 0;
        j.querySelector('.jstate').textContent = n ? (n === 1 ? '1 device in' : n + ' devices in') : 'Waiting…';
        j.classList.toggle('in', n > 0);
        if (!joinSet) j.querySelector('img').src = '/qr.svg?to=' + encodeURIComponent('/' + game + '/play?team=' + i);
      });
      if (!joinSet) {
        joinSet = true;
        fetch('/api/info').then((r) => r.json()).then((info) => {
          el('joinurl').textContent = 'or type ' + info.origin.replace(/^https?:\/\//, '');
        }).catch(() => {});
      }
    }
    if (st.phase === 'gameOver') {
      el('overTitle').textContent = st.winner === 'draw' ? "It's a draw!" : `${st.teams[st.winner].name} win!`;
      el('overScores').innerHTML = st.teams.map((t, i) => `<div class="os t${i}"><span>${esc(t.name)}</span><b>${t.score}</b></div>`).join('');
      el('overHint').textContent = 'Press Play again on a phone or iPad for a rematch';
    }

    const next = el('btnNext');
    next.textContent = st.nextLabel ? st.nextLabel + '  ▸' : '';
    next.classList.toggle('hide', !st.nextLabel);
    el('btnNew').classList.toggle('hide', st.phase === 'lobby');
    Sky.party(st.phase === 'gameOver');
    renderGame(st);
  }

  const queue = makeQueue(render);
  connect({ game, role: 'tv' }, (st) => queue.push(st), events);
  // Opening this screen tells the families' devices which game is on.
  fetch('/api/activate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game }) }).catch(() => {});

  el('btnNext').onclick = () => gact('next', { at: seen() });
  el('btnFull').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  };
  let sure = null;
  el('btnNew').onclick = () => {
    const b = el('btnNew');
    if (sure) { clearTimeout(sure); sure = null; b.textContent = 'New game'; gact('newGame'); return; }
    b.textContent = 'Wipe the scores? Click again';
    sure = setTimeout(() => { sure = null; b.textContent = 'New game'; }, 3000);
  };
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT' || e.repeat) return;
    if ((e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight') && S && S.nextLabel) { e.preventDefault(); gact('next', { at: seen() }); }
    if (e.key === 'f') el('btnFull').click();
  });
  let hideTimer = null;
  function showControls() {
    document.body.classList.add('ctl');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => document.body.classList.remove('ctl'), 4000);
  }
  const chip = () => setTimeout(() => el('soundchip').classList.toggle('hide', Snd.ready()), 300);
  window.addEventListener('mousemove', showControls);
  window.addEventListener('pointerdown', () => { showControls(); chip(); });
  window.addEventListener('keydown', chip);
  showControls();
}
