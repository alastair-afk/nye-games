'use strict';
// Scribble Rush - one person draws a secret word on the phone, the drawing
// appears on the telly, and their family shouts out what it is.
// The families take turns; every word guessed is a point.

const clean = (t, n) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n || 40);
const MAX_SKIPS = 3;
const MAX_POINTS = 9000;

class DrawGame {
  constructor(bank, opts = {}) {
    this.words = bank.words;
    this.now = opts.now || (() => Date.now());
    this.random = opts.random || Math.random;
    const names = opts.teamNames || ['Team One', 'Team Two'];
    this.ink = [];        // the drawing so far: a list of strokes, each a list of [x, y] (0-1000)
    this.inkCount = 0;
    this.s = {
      phase: 'lobby',
      teams: names.map((name) => ({ name, score: 0 })),
      settings: { turns: 3, seconds: 60 },
      turn: 0, team: 0, first: 1, word: null, got: [], missed: null, skips: 0,
      deadline: null, inkId: 0, event: null, eventId: 0, used: [],
    };
  }

  ev(kind, extra) { this.s.event = { id: ++this.s.eventId, kind, ...(extra || {}) }; }

  resetInk() { this.ink = []; this.inkCount = 0; this.s.inkId++; }

  nextWord() {
    const s = this.s;
    let free = this.words.map((_, i) => i).filter((i) => !s.used.includes(i));
    if (!free.length) { s.used = []; free = this.words.map((_, i) => i); }
    const i = free[Math.floor(this.random() * free.length)];
    s.used.push(i);
    s.word = this.words[i];
    s.wordAt = this.now();
    this.resetInk();
  }

  start() {
    const s = this.s;
    s.teams.forEach((t) => { t.score = 0; });
    s.first = 1 - s.first;          // the families take turns to go first
    Object.assign(s, { turn: 0, team: s.first, word: null, got: [], missed: null, deadline: null, phase: 'ready' });
    this.resetInk();
    this.ev('ready');
  }

  go(team) {
    const s = this.s;
    if (s.phase !== 'ready' || team !== s.team) return;
    s.got = []; s.skips = 0; s.missed = null;
    this.nextWord();
    s.deadline = this.now() + s.settings.seconds * 1000;
    s.phase = 'drawing';
    this.ev('go');
  }

  gotIt(team) {
    const s = this.s;
    if (s.phase !== 'drawing' || team !== s.team || this.tooSoon()) return;
    s.got.push(s.word);
    s.teams[team].score++;
    this.ev('got', { team, word: s.word });
    this.nextWord();
  }

  skip(team) {
    const s = this.s;
    if (s.phase !== 'drawing' || team !== s.team || s.skips >= MAX_SKIPS || this.tooSoon()) return;
    s.skips++;
    this.ev('skip', { team });
    this.nextWord();
  }

  // A word that has only just appeared can't be scored or skipped: that's a double tap.
  tooSoon() { return this.now() - (this.s.wordAt || 0) < 800; }

  endTurn() {
    const s = this.s;
    s.missed = s.word;
    s.word = null;
    s.deadline = null;
    s.phase = 'turnEnd';
    this.ev('time');
  }

  next() {
    const s = this.s;
    if (s.phase === 'lobby' || s.phase === 'gameOver') { this.start(); return; }
    if (s.phase !== 'turnEnd') return;
    s.turn++;
    if (s.turn >= s.settings.turns * 2) { s.phase = 'gameOver'; this.ev('gameOver'); return; }
    s.team = 1 - s.team;
    s.got = []; s.missed = null;
    this.resetInk();
    s.phase = 'ready';
    this.ev('ready');
  }

  // Points arrive as [x, y] or, for the start of a new line, [x, y, 1].
  addInk(team, pts) {
    const s = this.s;
    if (s.phase !== 'drawing' || team !== s.team || !Array.isArray(pts)) return null;
    const ok = [];
    for (const p of pts.slice(0, 150)) {
      if (!Array.isArray(p)) continue;
      const x = Math.round(Number(p[0]));
      const y = Math.round(Number(p[1]));
      if (!(x >= 0 && x <= 1000 && y >= 0 && y <= 1000) || this.inkCount >= MAX_POINTS) continue;
      const start = !!p[2] || !this.ink.length;
      if (start) this.ink.push([]);
      this.ink[this.ink.length - 1].push([x, y]);
      this.inkCount++;
      ok.push(start ? [x, y, 1] : [x, y]);
    }
    return ok.length ? ok : null;
  }

  tick() {
    const s = this.s;
    if (s.phase === 'drawing' && s.deadline && this.now() >= s.deadline) { this.endTurn(); return true; }
    return false;
  }

  act(a, p) {
    p = p || {};
    const s = this.s;
    const team = p.team === 0 || p.team === 1 ? p.team : null;
    switch (a) {
      case 'name': { const n = clean(p.name, 22); if (team != null && n) s.teams[team].name = n; break; }
      case 'settings': {
        if (s.phase !== 'lobby') break;
        if ([2, 3, 4].includes(Number(p.turns))) s.settings.turns = Number(p.turns);
        if ([45, 60, 90].includes(Number(p.seconds))) s.settings.seconds = Number(p.seconds);
        break;
      }
      case 'next': if (p.at == null || p.at === s.eventId) this.next(); break;
      case 'go': this.go(team); break;
      // the word comes with the press, so a double tap can't score the next word too
      case 'got': if (p.word == null || p.word === s.word) this.gotIt(team); break;
      case 'skip': if (p.word == null || p.word === s.word) this.skip(team); break;
      case 'clear': if (s.phase === 'drawing' && team === s.team) { this.resetInk(); this.ev('clear'); } break;
      case 'newGame':
        s.teams.forEach((t) => { t.score = 0; });
        Object.assign(s, { phase: 'lobby', turn: 0, word: null, got: [], missed: null, deadline: null });
        this.resetInk();
        this.ev('newGame');
        break;
      default:
    }
  }

  // The telly never gets the word; the families' devices do.
  view(referee, client) {
    const s = this.s;
    const secret = !!client && client.role === 'team';
    let nextLabel = null;
    if (s.phase === 'lobby') nextLabel = 'Start the game';
    if (s.phase === 'turnEnd') nextLabel = s.turn + 1 >= s.settings.turns * 2 ? 'Final scores' : 'Next turn';
    if (s.phase === 'gameOver') nextLabel = 'Play again';
    let winner = null;
    if (s.phase === 'gameOver') winner = s.teams[0].score === s.teams[1].score ? 'draw' : (s.teams[1].score > s.teams[0].score ? 1 : 0);
    return {
      game: 'draw', phase: s.phase, teams: s.teams, settings: s.settings,
      turn: s.turn, turnsTotal: s.settings.turns * 2, team: s.team,
      word: s.phase === 'drawing' && secret ? s.word : null,
      got: s.got, missed: s.phase === 'turnEnd' ? s.missed : null, skipsLeft: MAX_SKIPS - s.skips,
      inkId: s.inkId, timeLeft: s.deadline ? Math.max(0, s.deadline - this.now()) : null, timerTotal: s.settings.seconds,
      nextLabel, event: s.event, winner,
    };
  }
}

module.exports = { DrawGame };
