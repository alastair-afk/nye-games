'use strict';
/* Closest Call - a family's phone or iPad: type a number, lock it in. */

let qEnd = null;      // when the thinking time runs out, in this device's own time
let sentFor = 0;      // the question we last sent a number for

const num = (n, st) => (n == null ? '–' : st.year ? String(n) : Number(n).toLocaleString('en-GB'));
const digits = () => { const i = document.getElementById('gin'); return i ? i.value.replace(/[^\d]/g, '').slice(0, 10) : ''; };

function lockIn() {
  const d = digits();
  if (!S || S.phase !== 'question') return;
  if (!d) { set('gprev', 'Type a number first'); return; }
  sentFor = S.qn;
  Snd.blip();
  gact('guess', { n: d });
}

// Time nearly up with a number typed but not locked in: lock it in for them.
setInterval(() => {
  const c = document.getElementById('gclock');
  if (!S || S.phase !== 'question' || qEnd == null) return;
  const left = qEnd - performance.now();
  if (c) c.textContent = Math.max(0, Math.ceil(left / 1000)) + ' seconds left';
  if (left < 1500 && S.mine == null && sentFor !== S.qn && digits()) lockIn();
}, 200);

playStart('guess', {
  path: '/guess/play',
  lobbyHint: 'Eight questions. Every answer is a number. Closest family wins the points.',
  mid: (st) => (['lobby', 'gameOver'].includes(st.phase) ? '' : `Question ${st.qn} of ${st.total}`),
  viewKey: (st) => (st.phase === 'reveal' ? 'reveal' : st.mine != null ? 'locked' : 'ask'),
  HTML: {
    ask: () => '<p class="kick" id="gk"></p><h2 class="gqd" id="gq"></h2>'
      + '<input id="gin" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="13" placeholder="Your number" autocomplete="off" enterkeyhint="done">'
      + '<p class="fb" id="gprev"></p><button id="glock" class="big go">Lock it in</button><p class="wait" id="gclock"></p>',
    locked: () => '<p class="kick">Locked in</p><h2 class="gbig" id="gmine"></h2><p class="wait" id="gwait"></p>'
      + '<button id="gchange" class="big alt">Change it</button><p class="wait" id="gclock"></p>',
    reveal: () => '<p class="kick" id="rk"></p><h2 class="gbig" id="rh"></h2><p class="fb" id="rm"></p><p class="wait" id="rs"></p>',
  },
  wire(k, st) {
    if (k === 'ask') {
      const inp = document.getElementById('gin');
      inp.addEventListener('input', () => {
        const d = digits();
        set('gprev', d ? esc(num(Number(d), S) + (S.unit ? ' ' + S.unit : '')) : '');
      });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); lockIn(); } });
      document.getElementById('glock').addEventListener('click', lockIn);
      sentFor = 0;
    }
    if (k === 'locked') document.getElementById('gchange').addEventListener('click', () => gact('change'));
  },
  fill(k, st) {
    const unit = st.unit ? ' ' + esc(st.unit) : '';
    if (st.phase === 'question') qEnd = st._rx + st.timeLeft;
    if (k === 'ask') {
      set('gk', `Question ${st.qn} of ${st.total} · keep it secret`);
      set('gq', esc(st.q));
    }
    if (k === 'locked') {
      set('gmine', num(st.mine, st) + unit);
      set('gwait', `Waiting for ${esc(st.teams[1 - TEAM].name)}…`);
    }
    if (k === 'reveal') {
      const mine = st.guesses[TEAM];
      const r = st.result;
      if (!r) {
        set('rk', 'You said');
        set('rh', mine == null ? 'No guess' : num(mine, st) + unit);
        set('rm', st.stage === 1 && st.hint ? { higher: 'It\'s higher…', lower: 'It\'s lower…', between: 'It\'s in between…', exact: 'Somebody is spot on…' }[st.hint] : '');
        set('rs', 'Watch the big screen');
      } else {
        set('rk', 'The answer');
        set('rh', num(st.answer, st) + unit);
        const won = r.winner === TEAM || r.winner === 'tie';
        const m = document.getElementById('rm');
        m.className = 'fb ' + (won ? 'good' : 'bad');
        m.textContent = r.winner === 'tie' ? `Dead heat! +${r.pts[TEAM]}` : won ? `Closest! +${r.pts[TEAM]}` : r.winner == null ? 'Nobody guessed' : 'They were closer';
        set('rs', mine == null ? 'You didn\'t lock in a number' : r.off[TEAM] === 0 ? `You said ${num(mine, st)}: spot on!` : `You said ${num(mine, st)}: ${num(r.off[TEAM], { year: false })} away`);
      }
      if (st._fresh && st.event && st.event.kind === 'answer') { if (r && (r.winner === TEAM || r.winner === 'tie')) Snd.ding(); else Snd.wrong(); }
    }
  },
});
