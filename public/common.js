'use strict';
/* Shared by every screen: live connection, button presses, sounds. */

const $ = (sel, root) => (root || document).querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Keeps a live line open to the server and calls onState with every update.
// Rebuilds the line itself if it goes quiet (iPads dozing off, wifi blips).
function connect(params, onState, events) {
  let es = null;
  let last = 0;
  function open() {
    if (es) es.close();
    last = Date.now();
    es = new EventSource('/events?' + new URLSearchParams(params));
    es.onopen = () => { last = Date.now(); document.body.classList.remove('offline'); };
    es.onerror = () => document.body.classList.add('offline');
    es.addEventListener('ping', () => { last = Date.now(); });
    Object.keys(events || {}).forEach((k) => es.addEventListener(k, (e) => { last = Date.now(); events[k](JSON.parse(e.data)); }));
    es.onmessage = (e) => {
      last = Date.now();
      document.body.classList.remove('offline');
      const st = JSON.parse(e.data);
      st._rx = performance.now();
      onState(st);
    };
  }
  open();
  setInterval(() => { if (Date.now() - last > 25000) { document.body.classList.add('offline'); open(); } }, 5000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - last > 12000) open();
  });
}

// A family's device follows whichever game the big screen opened last.
const PLAY_PATH = { showdown: '/play', know: '/know/play', draw: '/draw/play', dash: '/dash/play', guess: '/guess/play' };
function followGame(st, mine, team) {
  if (!st.active || st.active === mine || team == null || !PLAY_PATH[st.active]) return false;
  location.replace(PLAY_PATH[st.active] + '?team=' + team);
  return true;
}

async function act(a, extra) {
  try {
    const r = await fetch('/api/act', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ a, ...(extra || {}) }),
    });
    return r.ok;
  } catch (e) { return false; }
}

// Plays updates in order. `before(state)` may return a pause in ms (used for
// the moment of suspense between a guess and its result).
function makeQueue(apply, before) {
  const items = [];
  let busy = false;
  let lastEvent = null;
  async function pump() {
    if (busy) return;
    busy = true;
    while (items.length) {
      const st = items.shift();
      const id = st.event ? st.event.id : 0;
      st._fresh = lastEvent !== null && id > lastEvent;
      lastEvent = id;
      if (st._fresh && before && items.length < 3) {
        const ms = before(st);
        if (ms) await sleep(ms);
      }
      try { apply(st); } catch (e) { console.error(e); }
    }
    busy = false;
  }
  return { push(st) { items.push(st); pump(); } };
}

// When the clock in this update runs out, in this device's own time.
const deadlineOf = (st) => (st.timeLeft == null ? null : st._rx + st.timeLeft);

// ---------- sounds, all made in the browser ----------
const Snd = (() => {
  let ctx = null;
  function wake() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(o) {
    const t0 = ctx.currentTime + (o.t || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t0 + o.dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol || 0.2, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.05);
  }
  const make = (notes) => () => { if (ctx && ctx.state === 'running') notes.forEach(tone); };
  return {
    wake,
    ready: () => !!ctx && ctx.state === 'running',
    ding: make([
      { f: 1318.5, type: 'triangle', dur: 0.9, vol: 0.28 },
      { f: 1975.5, dur: 0.7, vol: 0.12 },
      { f: 2637, dur: 0.5, vol: 0.06, t: 0.02 },
    ]),
    reveal: make([{ f: 784, type: 'triangle', dur: 0.5, vol: 0.16 }, { f: 1175, dur: 0.4, vol: 0.06 }]),
    wrong: make([
      { f: 98, type: 'sawtooth', dur: 0.8, vol: 0.3 },
      { f: 104, type: 'square', dur: 0.8, vol: 0.14 },
    ]),
    buzzIn: make([
      { f: 520, f2: 1040, type: 'square', dur: 0.16, vol: 0.14 },
      { f: 1040, type: 'square', dur: 0.24, vol: 0.12, t: 0.16 },
    ]),
    blip: make([{ f: 660, type: 'triangle', dur: 0.12, vol: 0.14 }]),
    tick: make([{ f: 1000, type: 'square', dur: 0.04, vol: 0.07 }]),
    sting: make([
      { f: 392, type: 'triangle', dur: 0.25, vol: 0.2 },
      { f: 523.3, type: 'triangle', dur: 0.25, vol: 0.2, t: 0.14 },
      { f: 784, type: 'triangle', dur: 0.5, vol: 0.22, t: 0.28 },
    ]),
    fanfare: make([
      { f: 523.3, type: 'triangle', dur: 0.3, vol: 0.22 },
      { f: 659.3, type: 'triangle', dur: 0.3, vol: 0.22, t: 0.14 },
      { f: 784, type: 'triangle', dur: 0.3, vol: 0.22, t: 0.28 },
      { f: 1046.5, type: 'triangle', dur: 1.1, vol: 0.26, t: 0.42 },
      { f: 784, dur: 1.1, vol: 0.12, t: 0.42 },
      { f: 659.3, dur: 1.1, vol: 0.1, t: 0.42 },
    ]),
  };
})();
['pointerdown', 'keydown', 'touchstart'].forEach((e) => window.addEventListener(e, () => Snd.wake(), { passive: true }));
