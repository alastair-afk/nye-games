'use strict';
// Countdown Clash - three quick-fire events, each played with one big button
// on the family's phone or iPad. Every go is worth 10 points.

const clean = (t, n) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n || 40);
const POINTS = 10;
const TARGETS = [10, 7, 13];
const EVENTS = [
  { key: 'race', name: 'Rocket Race', goes: 3, how: 'Tap as fast as you can for 10 seconds. The most taps wins.' },
  { key: 'stop', name: 'Stop the Clock', goes: 3, how: 'The clock vanishes after 3 seconds. Stop it as close to the target as you can.' },
  { key: 'react', name: 'Wait For It', goes: 5, how: 'Tap the moment it turns green. Tap too soon and the other family takes the points.' },
];

class DashGame {
  constructor(opts = {}) {
    this.now = opts.now || (() => Date.now());
    this.random = opts.random || Math.random;
    const names = opts.teamNames || ['Team One', 'Team Two'];
    this.s = {
      phase: 'lobby', teams: names.map((name) => ({ name, score: 0 })),
      ei: 0, go: 0, live: null, result: null, autoAt: null, event: null, eventId: 0,
    };
  }

  note(kind, extra) { this.s.event = { id: ++this.s.eventId, kind, ...(extra || {}) }; }

  start() {
    const s = this.s;
    s.teams.forEach((t) => { t.score = 0; });
    s.ei = 0; s.go = 0;
    this.intro();
  }

  intro() {
    const s = this.s;
    Object.assign(s, { phase: 'intro', live: null, result: null, autoAt: this.now() + 7000 });
    this.note('intro');
  }

  countdown() {
    const s = this.s;
    Object.assign(s, { phase: 'countdown', live: null, result: null, autoAt: this.now() + 3600 });
    this.note('countdown');
  }

  begin() {
    const s = this.s;
    const t = this.now();
    const key = EVENTS[s.ei].key;
    if (key === 'race') s.live = { taps: [0, 0], deadline: t + 10000 };
    if (key === 'stop') {
      const target = TARGETS[s.go % TARGETS.length];
      s.live = { startAt: t, target, times: [null, null], deadline: t + (target + 6) * 1000 };
    }
    if (key === 'react') s.live = { goAt: t + 2500 + this.random() * 4500, green: false, greenAt: null, deadline: null };
    s.phase = 'live';
    s.autoAt = null;
    this.note('live');
  }

  tap(team, n) {
    const s = this.s;
    if (s.phase !== 'live' || team == null) return;
    const key = EVENTS[s.ei].key;
    const L = s.live;
    if (key === 'race') {
      L.taps[team] += Math.max(1, Math.min(30, Math.floor(Number(n)) || 1));
    } else if (key === 'stop') {
      if (L.times[team] != null) return;
      L.times[team] = Math.round((this.now() - L.startAt) / 10) / 100;
      this.note('stopped', { team });
      if (L.times.every((x) => x != null)) this.finish();
    } else if (!L.green) {
      this.finish({ winner: 1 - team, early: team });
    } else {
      this.finish({ winner: team, ms: Math.round(this.now() - L.greenAt) });
    }
  }

  finish(given) {
    const s = this.s;
    const key = EVENTS[s.ei].key;
    const L = s.live;
    let r;
    if (key === 'race') {
      const [a, b] = L.taps;
      r = { winner: a === b ? 'tie' : a > b ? 0 : 1, taps: L.taps };
    } else if (key === 'stop') {
      const d = L.times.map((t) => (t == null ? null : Math.round(Math.abs(t - L.target) * 100) / 100));
      let winner = null;
      if (d[0] != null && d[1] != null) winner = d[0] === d[1] ? 'tie' : d[0] < d[1] ? 0 : 1;
      else if (d[0] != null) winner = 0;
      else if (d[1] != null) winner = 1;
      r = { winner, times: L.times, off: d, target: L.target };
    } else {
      r = given || { winner: null };
    }
    r.key = key;
    if (r.winner === 'tie') s.teams.forEach((t) => { t.score += POINTS; });
    else if (r.winner === 0 || r.winner === 1) s.teams[r.winner].score += POINTS;
    Object.assign(s, { phase: 'result', result: r, live: null, autoAt: null });
    this.note('result', { winner: r.winner });
  }

  next() {
    const s = this.s;
    if (s.phase === 'lobby' || s.phase === 'gameOver') { this.start(); return; }
    if (s.phase === 'intro') { this.countdown(); return; }
    if (s.phase !== 'result') return;
    s.go++;
    if (s.go < EVENTS[s.ei].goes) { this.countdown(); return; }
    s.go = 0; s.ei++;
    if (s.ei < EVENTS.length) { this.intro(); return; }
    Object.assign(s, { ei: EVENTS.length - 1, phase: 'gameOver', result: null, live: null });
    this.note('gameOver');
  }

  tick() {
    const s = this.s;
    const t = this.now();
    if (s.autoAt && t >= s.autoAt) {
      s.autoAt = null;
      if (s.phase === 'intro') this.countdown();
      else if (s.phase === 'countdown') this.begin();
      return true;
    }
    if (s.phase !== 'live') return false;
    const L = s.live;
    const key = EVENTS[s.ei].key;
    if (key === 'react') {
      if (!L.green && t >= L.goAt) { L.green = true; L.greenAt = t; L.deadline = t + 5000; this.note('green'); return true; }
      if (L.green && t >= L.deadline) { this.finish({ winner: null }); return true; }
      return false;
    }
    if (t >= L.deadline) { this.finish(); return true; }
    return false;
  }

  act(a, p) {
    p = p || {};
    const s = this.s;
    const team = p.team === 0 || p.team === 1 ? p.team : null;
    switch (a) {
      case 'name': { const n = clean(p.name, 22); if (team != null && n) s.teams[team].name = n; break; }
      case 'next': if (p.at == null || p.at === s.eventId) this.next(); break;
      case 'tap': this.tap(team, p.n); break;
      case 'newGame':
        s.teams.forEach((t) => { t.score = 0; });
        Object.assign(s, { phase: 'lobby', ei: 0, go: 0, live: null, result: null, autoAt: null });
        this.note('newGame');
        break;
      default:
    }
  }

  // The moment the light will turn green never leaves the server.
  view() {
    const s = this.s;
    const t = this.now();
    const meta = EVENTS[s.ei];
    let live = null;
    if (s.phase === 'live') {
      const L = s.live;
      if (meta.key === 'race') live = { taps: L.taps, timeLeft: Math.max(0, L.deadline - t) };
      if (meta.key === 'stop') live = { target: L.target, elapsed: t - L.startAt, stopped: L.times.map((x) => x != null) };
      if (meta.key === 'react') live = { green: L.green };
    }
    let nextLabel = null;
    if (s.phase === 'lobby') nextLabel = 'Start the game';
    if (s.phase === 'result') nextLabel = s.go + 1 < meta.goes ? 'Next go' : s.ei + 1 < EVENTS.length ? 'Next event' : 'Final scores';
    if (s.phase === 'gameOver') nextLabel = 'Play again';
    let winner = null;
    if (s.phase === 'gameOver') winner = s.teams[0].score === s.teams[1].score ? 'draw' : (s.teams[1].score > s.teams[0].score ? 1 : 0);
    return {
      game: 'dash', phase: s.phase, teams: s.teams, ei: s.ei, events: EVENTS.length, meta, go: s.go,
      target: meta.key === 'stop' ? TARGETS[s.go % TARGETS.length] : null,
      live, result: s.result, autoLeft: s.autoAt ? Math.max(0, s.autoAt - t) : null,
      nextLabel, event: s.event, winner,
    };
  }
}

module.exports = { DashGame, EVENTS };
