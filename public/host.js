'use strict';
/* The referee's phone: sees the hidden answers and can overrule the game. */

const el = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let PIN = sessionStorage.getItem('ms-pin') || '';
let S = null;
const ref = (a, extra) => act(a, { pin: PIN, ...(extra || {}) });

async function tryPin(pin) {
  const r = await fetch('/api/pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) });
  const j = await r.json();
  if (!j.ok) return false;
  PIN = pin;
  sessionStorage.setItem('ms-pin', pin);
  el('gate').hidden = true;
  el('panel').hidden = false;
  connect({ role: 'host', pin }, render);
  return true;
}

el('gate').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!(await tryPin(el('pin').value.trim()))) el('gateErr').textContent = 'That PIN isn\'t right.';
});
if (PIN) tryPin(PIN);

const PHASE = {
  lobby: 'Waiting to start', roundIntro: 'Round title showing', faceoff: 'Buzz-in', decide: 'Play or pass?',
  play: 'Playing the board', steal: 'Steal attempt', roundEnd: 'Round over', gameOver: 'Game over',
  finalIntro: 'Final: intro', finalReady: 'Final: ready', finalRun: 'Final: clock running', finalReveal: 'Final: revealing', finalDone: 'Final: finished',
};

function render(st) {
  S = st;
  el('hscores').innerHTML = st.teams.map((t, i) => `<div class="hs c${i}${st.turn === i ? ' on' : ''}"><span>${esc(t.name)}</span><b>${t.score}</b></div>`).join('');
  const turn = st.turn != null ? ` · ${esc(st.teams[st.turn].name)} to answer` : '';
  el('hstatus').innerHTML = `<b>${PHASE[st.phase] || st.phase}</b>${st.round ? ' · round ' + st.round : ''}${turn}${st.phase === 'play' ? ' · strikes ' + st.strikes : ''}`;

  el('hNext').textContent = st.nextLabel || 'Nothing to press';
  el('hNext').disabled = !st.nextLabel;
  el('hUndo').disabled = !st.canUndo;

  const inRound = !!st.q && !st.final;
  el('hRound').hidden = !inRound;
  if (inRound) {
    el('hq').textContent = st.q.text;
    const live = st.turn != null && ['faceoff', 'play', 'steal'].includes(st.phase);
    el('hAnswers').innerHTML = st.q.answers.map((a, i) =>
      `<button class="ha${a.revealed ? ' out' : ''}" data-i="${i}" ${a.revealed || !live ? 'disabled' : ''}><span>${i + 1}. ${esc(a.text)}</span><b>${a.points}</b></button>`).join('');
    el('hStrike').disabled = !live;
    st.teams.forEach((t, i) => { el('hCtl' + i).textContent = `Give the board to ${t.name}`; });
  }

  const f = st.final;
  el('hFinal').hidden = !f;
  if (f && f.full) {
    el('hFinalRows').innerHTML = f.full.qs.map((q, qi) => {
      const cells = [0, 1].map((p) => {
        const a = f.full.runs[p][qi];
        const opts = ['<option value="-1">0 · not on the list</option>']
          .concat(q.answers.map((x, k) => `<option value="${k}"${a.idx === k ? ' selected' : ''}>${x.points} · ${esc(x.text)}</option>`)).join('');
        return `<label>P${p + 1}: <i>${esc(a.text || '-')}</i><select data-p="${p}" data-q="${qi}">${opts}</select></label>`;
      }).join('');
      return `<div class="hf"><b>${esc(q.text)}</b>${cells}</div>`;
    }).join('');
  }

  el('hAdjust').innerHTML = st.teams.map((t, i) =>
    `<div class="hrow adj"><span>${esc(t.name)}</span>${[-10, -1, 1, 10].map((d) => `<button data-t="${i}" data-d="${d}">${d > 0 ? '+' : ''}${d}</button>`).join('')}</div>`).join('');
  el('hFinalStart').hidden = !['gameOver', 'finalDone'].includes(st.phase);
}

el('hNext').onclick = () => act('next');
el('hUndo').onclick = () => ref('undo');
el('hStrike').onclick = () => ref('strike');
el('hSkip').onclick = () => act('skip');
el('hCtl0').onclick = () => ref('control', { team: 0 });
el('hCtl1').onclick = () => ref('control', { team: 1 });
el('hFinalStart').onclick = () => act('final');
el('hAnswers').onclick = (e) => { const b = e.target.closest('button'); if (b && !b.disabled) ref('award', { idx: Number(b.dataset.i) }); };
el('hAdjust').onclick = (e) => { const b = e.target.closest('button'); if (b) ref('score', { team: Number(b.dataset.t), delta: Number(b.dataset.d) }); };
el('hFinalRows').onchange = (e) => {
  const s = e.target;
  if (s.tagName === 'SELECT') ref('finalFix', { player: Number(s.dataset.p), qi: Number(s.dataset.q), idx: Number(s.value) });
};
let sure = null;
el('hNew').onclick = () => {
  const b = el('hNew');
  if (sure) { clearTimeout(sure); sure = null; b.textContent = 'New game'; act('newGame'); return; }
  b.textContent = 'Wipe the scores? Tap again';
  sure = setTimeout(() => { sure = null; b.textContent = 'New game'; }, 3000);
};
