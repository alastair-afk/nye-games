'use strict';
/* Closest Call - the big screen. */

let mode = '';
let qEnd = null;      // when the thinking time runs out, in this screen's own time
let lastSec = null;

const num = (n, st) => (n == null ? '–' : st.year ? String(n) : Number(n).toLocaleString('en-GB'));

function build(kind, html) {
  if (mode === kind) return false;
  mode = kind;
  el('arena').innerHTML = html;
  el('arena').dataset.kind = kind.split(':')[0];
  return true;
}

const HINTS = {
  higher: ['▲ Higher', 'than both guesses'],
  lower: ['▼ Lower', 'than both guesses'],
  between: ['◆ In between', 'the two guesses'],
  exact: ['★ Spot on!', 'Somebody has it exactly right'],
};

function middle(st) {
  if (st.stage === 0) return '<div class="gtease">The real answer is…</div>';
  if (st.stage === 1) {
    const h = HINTS[st.hint] || ['…', ''];
    const sub = st.both || st.hint === 'exact' ? h[1] : 'than the only guess';
    return `<div class="ghint ${st.hint}">${h[0]}</div><div class="gsub">${sub}</div>`;
  }
  const unit = st.unit ? ` <small>${esc(st.unit)}</small>` : '';
  return `<div class="gans">${num(st.answer, st)}${unit}</div><div class="gsub">${esc(st.note || '')}</div>`;
}

function cards(st) {
  return [0, 1].map((i) => {
    const g = st.guesses[i];
    const r = st.result;
    let small = g == null ? 'no guess' : '&nbsp;';
    let em = '';
    let win = false;
    if (r) {
      win = r.winner === i || r.winner === 'tie';
      if (g != null) small = r.off[i] === 0 ? 'spot on!' : `${num(r.off[i], { year: false })} away`;
      if (r.pts[i]) em = '+' + r.pts[i];
    }
    return `<div class="rcard t${i} ${win ? 'win' : ''} ${r ? '' : 'open'}"><span>${esc(st.teams[i].name)}</span><b>${num(g, st)}</b><small>${small}</small><em>${em}</em></div>`;
  }).join('');
}

function renderGame(st) {
  const playing = st.phase === 'question' || st.phase === 'reveal';
  el('roundlabel').textContent = playing ? `Question ${st.qn} of ${st.total}` : '';
  el('qlabel').textContent = playing ? 'Closest wins' : '';
  let status = '';

  if (st.phase === 'question') {
    build('ask:' + st.qn, `<div class="gq">${esc(st.q)}</div><div class="grow">`
      + `<div class="gchip t0" id="gc0"></div><div class="timer" id="gtimer"><span></span></div><div class="gchip t1" id="gc1"></div></div>`);
    [0, 1].forEach((i) => {
      el('gc' + i).innerHTML = `<span>${esc(st.teams[i].name)}</span><b>${st.locked[i] ? 'Locked in ✓' : 'Thinking…'}</b>`;
      el('gc' + i).classList.toggle('in', st.locked[i]);
    });
    qEnd = st._rx + st.timeLeft;
    status = 'Type your number on your phone or iPad and lock it in. No peeking!';
  }
  if (st.phase === 'reveal') {
    build(`show:${st.qn}:${st.stage}`, `<div class="gq small">${esc(st.q)}</div><div class="gmid">${middle(st)}</div><div class="rcards">${cards(st)}</div>`);
    if (st.stage >= 2) {
      const r = st.result;
      const who = r.winner === 'tie' ? 'Dead heat! Points each' : r.winner == null ? 'Nobody guessed' : `${esc(st.teams[r.winner].name)} are closest`;
      status = `${who} · press <b>${esc(st.nextLabel)}</b> on a phone or iPad`;
    }
  }
  el('kstatus').innerHTML = '<span>' + status + '</span>';

  const ev = st.event;
  if (st._fresh && ev) {
    if (ev.kind === 'question') { Snd.sting(); lastSec = null; }
    if (ev.kind === 'locked') Snd.blip();
    if (ev.kind === 'reveal') Snd.buzzIn();
    if (ev.kind === 'hint') Snd.sting();
    if (ev.kind === 'answer') { if (ev.winner == null) Snd.wrong(); else Snd.ding(); }
    if (ev.kind === 'gameOver') Snd.fanfare();
  }
}

setInterval(() => {
  if (!S || S.phase !== 'question' || !el('gtimer') || qEnd == null) return;
  const secs = ring(el('gtimer'), Math.max(0, qEnd - performance.now()), 60);
  if (secs !== lastSec) { if (lastSec != null && secs <= 5 && secs > 0) Snd.tick(); lastSec = secs; }
}, 100);

tvStart('guess', { lobby: 's-lobby', question: 's-go', reveal: 's-go', gameOver: 's-over' }, renderGame);
