'use strict';
/* Countdown Clash - a family's phone or iPad: one big button. */

let local = 0;        // taps this go, counted here so the number keeps up with the finger
let pending = 0;      // taps not sent yet
let tapGo = '';       // the go those taps belong to
let sentFor = '';     // the go we've already sent our one press for

setInterval(() => {
  if (!pending) return;
  if (!S || S.phase !== 'live') { pending = 0; return; }
  const n = pending;
  pending = 0;
  gact('tap', { n });
}, 100);

playStart('dash', {
  path: '/dash/play',
  lobbyHint: 'Three events, one big button. Swap who presses it every go.',
  mid: (st) => (['lobby', 'gameOver'].includes(st.phase) ? '' : st.meta.name),
  viewKey: (st) => (st.phase === 'intro' ? 'intro' : 'pad'),
  HTML: {
    intro: () => '<p class="kick" id="ik"></p><h2 id="it"></h2><p class="wait" id="ih"></p>',
    pad: () => '<p class="kick" id="pk"></p><button id="tapbtn" class="buzzer off"></button><p class="fb" id="pmsg"></p>',
  },
  wire(k) {
    if (k !== 'pad') return;
    const btn = document.getElementById('tapbtn');
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!S || S.phase !== 'live') return;
      const id = S.ei + '.' + S.go;
      if (S.meta.key === 'race') {
        if (tapGo !== id) { tapGo = id; local = 0; }
        local++; pending++;
        document.getElementById('pmsg').textContent = local + ' taps';
      } else if (sentFor !== id) {
        sentFor = id;
        Snd.blip();
        gact('tap');
      }
    });
  },
  fill(k, st) {
    const key = st.meta.key;
    if (k === 'intro') {
      set('ik', `Event ${st.ei + 1} of ${st.events}`);
      set('it', esc(st.meta.name));
      set('ih', esc(st.meta.how) + '<br>Choose who presses first.');
      return;
    }
    const btn = document.getElementById('tapbtn');
    const id = st.ei + '.' + st.go;
    let label = '';
    let cls = 'off';
    let msg = null;
    set('pk', `${esc(st.meta.name)} · go ${st.go + 1} of ${st.meta.goes}`);
    if (st.phase === 'countdown') {
      label = 'Ready…';
      msg = key === 'race' ? 'Tap as fast as you can on GO' : key === 'stop' ? `Stop the clock on exactly ${st.target}.00` : 'Do not tap until it turns green!';
    } else if (st.phase === 'live') {
      if (key === 'race') { label = 'TAP!'; cls = ''; if (tapGo !== id) msg = 'Go go go!'; }
      if (key === 'stop') {
        const done = st.live.stopped[TEAM];
        label = done ? 'Stopped' : 'STOP';
        cls = done ? 'off' : '';
        msg = done ? 'Locked in. Watch the big screen.' : `Stop it on ${st.live.target}.00`;
      }
      if (key === 'react') { label = st.live.green ? 'GO!' : 'Wait…'; cls = st.live.green ? 'green' : 'red'; msg = ''; }
    } else if (st.phase === 'result') {
      const r = st.result;
      const won = r.winner === TEAM || r.winner === 'tie';
      label = won ? '+10' : '0';
      msg = r.winner === 'tie' ? 'Dead heat! 10 points each' : r.winner === TEAM ? 'You take this one!' : r.winner == null ? 'Nobody takes it' : 'They take this one';
      if (r.early === TEAM) msg = 'Too soon! They take the points';
    }
    btn.textContent = label;
    btn.className = 'buzzer ' + cls;
    if (msg != null) document.getElementById('pmsg').textContent = msg;
    if (st._fresh && st.event && st.event.kind === 'result') { if (st.result.winner === TEAM || st.result.winner === 'tie') Snd.ding(); else Snd.wrong(); }
  },
});
