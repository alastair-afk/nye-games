'use strict';
/* Countdown Clash - the big screen. */

let mode = '';        // what the arena is showing
let t0 = null;        // when the visible clock started, in this screen's own time
let autoEnd = null;   // when the 3-2-1 runs out
let raceEnd = null;
let lastNum = null;

function build(kind, html) {
  if (mode === kind) return;
  mode = kind;
  el('arena').innerHTML = html;
  el('arena').dataset.kind = kind.split(':')[0];
}

function card(st, i, big, note) {
  const r = st.result;
  const won = r.winner === i || r.winner === 'tie';
  return `<div class="rcard t${i} ${won ? 'win' : ''}"><span>${esc(st.teams[i].name)}</span><b>${big}</b><small>${note}</small><em>${won ? '+10' : ''}</em></div>`;
}

function resultHTML(st) {
  const r = st.result;
  const name = (i) => esc(st.teams[i].name);
  let title = r.winner === 'tie' ? 'Dead heat! 10 points each' : r.winner == null ? 'Nobody takes it' : `${name(r.winner)} take it!`;
  let cards = '';
  if (r.key === 'race') cards = [0, 1].map((i) => card(st, i, r.taps[i], 'taps')).join('');
  if (r.key === 'stop') {
    cards = [0, 1].map((i) => (r.times[i] == null
      ? card(st, i, '–', 'never stopped it')
      : card(st, i, r.times[i].toFixed(2), `${r.off[i].toFixed(2)} away from ${r.target}.00`))).join('');
  }
  if (r.key === 'react') {
    if (r.early != null) { title = `${name(r.early)} jumped the gun!`; cards = [0, 1].map((i) => card(st, i, i === r.early ? 'Too soon' : '✓', i === r.early ? 'tapped before green' : 'takes the points')).join(''); }
    else if (r.winner != null) cards = [0, 1].map((i) => card(st, i, i === r.winner ? (r.ms / 1000).toFixed(2) : '…', i === r.winner ? 'seconds to react' : 'too slow')).join('');
    else { title = 'Nobody tapped!'; cards = [0, 1].map((i) => card(st, i, '…', 'asleep?')).join(''); }
  }
  return `<div class="rtitle">${title}</div><div class="rcards">${cards}</div>`;
}

function renderGame(st) {
  const playing = !['lobby', 'gameOver'].includes(st.phase);
  const key = st.meta.key;
  const goId = st.ei + '.' + st.go;
  el('roundlabel').textContent = playing ? `Event ${st.ei + 1} of ${st.events} · ${st.meta.name}` : '';
  el('qlabel').textContent = playing && st.phase !== 'intro' ? `Go ${st.go + 1} of ${st.meta.goes}` : '';
  autoEnd = st.autoLeft != null ? st._rx + st.autoLeft : null;
  let status = '';

  if (st.phase === 'intro') {
    el('introKicker').textContent = `Event ${st.ei + 1} of ${st.events}`;
    el('introTitle').textContent = st.meta.name;
    el('introHint').innerHTML = esc(st.meta.how) + `<br>${st.meta.goes} goes · 10 points each · swap who presses every go`;
  }
  if (st.phase === 'countdown') {
    build('count:' + goId, '<div class="cnum" id="cnum">3</div><div class="csub" id="csub"></div>');
    el('csub').textContent = key === 'race' ? 'Fingers ready…'
      : key === 'stop' ? `Stop the clock on exactly ${st.target}.00 seconds` : 'Do NOT tap until it turns green';
    lastNum = null;
  }
  if (st.phase === 'live' && key === 'race') {
    build('race:' + goId, '<div class="lanes">' + [0, 1].map((i) => `<div class="lane t${i}"><div class="track"><div class="rocket" id="rk${i}"><i>🚀</i></div></div><div class="lname">${esc(st.teams[i].name)}</div><div class="ltaps" id="tp${i}">0</div></div>`).join('<div class="timer" id="rtimer"><span></span></div>') + '</div>');
    const goal = Math.max(70, Math.max(...st.live.taps) * 1.08);
    [0, 1].forEach((i) => {
      el('rk' + i).style.bottom = Math.min(100, (st.live.taps[i] / goal) * 100) + '%';
      el('tp' + i).textContent = st.live.taps[i];
    });
    raceEnd = st._rx + st.live.timeLeft;
    status = 'TAP! TAP! TAP!';
  }
  if (st.phase === 'live' && key === 'stop') {
    build('stop:' + goId, `<div class="ctarget">Stop it on exactly <b>${st.live.target}.00</b></div><div class="cclock" id="cclock">0.00</div><div class="cstops">${[0, 1].map((i) => `<span class="c${i}" id="cs${i}"></span>`).join('')}</div>`);
    t0 = st._rx - st.live.elapsed;
    [0, 1].forEach((i) => {
      el('cs' + i).textContent = `${st.teams[i].name}: ${st.live.stopped[i] ? 'stopped ✓' : 'counting…'}`;
      el('cs' + i).classList.toggle('done', st.live.stopped[i]);
    });
  }
  if (st.phase === 'live' && key === 'react') {
    build('react:' + goId, '<div class="light" id="light"></div>');
    el('light').textContent = st.live.green ? 'GO!' : 'Wait for it…';
    el('light').classList.toggle('green', st.live.green);
  }
  if (st.phase === 'result') {
    build('result:' + goId, resultHTML(st));
    status = `Press <b>${esc(st.nextLabel)}</b> on a phone or iPad`;
  }
  el('kstatus').innerHTML = '<span>' + status + '</span>';

  const ev = st.event;
  if (st._fresh && ev) {
    if (ev.kind === 'intro') Snd.sting();
    if (ev.kind === 'live' && key !== 'react') Snd.buzzIn();
    if (ev.kind === 'green') Snd.ding();
    if (ev.kind === 'stopped') Snd.blip();
    if (ev.kind === 'result') { if (ev.winner == null) Snd.wrong(); else Snd.sting(); }
    if (ev.kind === 'gameOver') Snd.fanfare();
  }
}

setInterval(() => {
  if (!S) return;
  const now = performance.now();
  if (S.phase === 'countdown' && autoEnd != null && el('cnum')) {
    const n = Math.max(1, Math.min(3, Math.ceil((autoEnd - now - 300) / 1000)));
    el('cnum').textContent = n;
    if (n !== lastNum) { lastNum = n; Snd.tick(); el('cnum').classList.remove('beat'); void el('cnum').offsetWidth; el('cnum').classList.add('beat'); }
  }
  if (S.phase === 'live' && S.meta.key === 'race' && el('rtimer')) ring(el('rtimer'), Math.max(0, raceEnd - now), 10);
  if (S.phase === 'live' && S.meta.key === 'stop' && el('cclock')) {
    const t = (now - t0) / 1000;
    el('cclock').textContent = t < 3 ? t.toFixed(2) : '?.??';
    el('cclock').classList.toggle('hidden', t >= 3);
  }
}, 40);

tvStart('dash', { lobby: 's-lobby', intro: 's-intro', countdown: 's-go', live: 's-go', result: 's-go', gameOver: 's-over' }, renderGame);
