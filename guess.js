'use strict';
// Closest Call - the higher-or-lower numbers game. Both families secretly
// lock in a number on their device. The big screen then says whether the real
// answer is higher or lower than the guesses, and the closest family scores.

const clean = (t, n) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n || 40);
const PER_GAME = 8;
const ANSWER_MS = 60000;
const POINTS = 10;      // closest guess
const BONUS = 10;       // on top, for a guess that is exactly right

class GuessGame {
  constructor(bank, opts = {}) {
    this.bank = bank;
    this.now = opts.now || (() => Date.now());
    this.random = opts.random || Math.random;
    const names = opts.teamNames || ['Team One', 'Team Two'];
    this.s = {
      phase: 'lobby', teams: names.map((name) => ({ name, score: 0 })),
      order: [], used: [], qi: 0, guesses: [null, null], deadline: null,
      stage: 0, stageAt: null, result: null, event: null, eventId: 0,
    };
  }

  note(kind, extra) { this.s.event = { id: ++this.s.eventId, kind, ...(extra || {}) }; }

  // Eight questions nobody has had yet tonight (the pile is reshuffled when it runs out).
  start() {
    const s = this.s;
    let left = this.bank.map((_, i) => i).filter((i) => !s.used.includes(i));
    if (left.length < PER_GAME) { s.used = []; left = this.bank.map((_, i) => i); }
    const picks = [];
    while (picks.length < PER_GAME) picks.push(left.splice(Math.floor(this.random() * left.length), 1)[0]);
    s.used.push(...picks);
    s.order = picks;
    s.qi = 0;
    s.teams.forEach((t) => { t.score = 0; });
    this.ask();
  }

  ask() {
    const s = this.s;
    Object.assign(s, { phase: 'question', guesses: [null, null], deadline: this.now() + ANSWER_MS, stage: 0, stageAt: null, result: null });
    this.note('question');
  }

  guess(team, n) {
    const s = this.s;
    if (s.phase !== 'question' || team == null) return;
    const digits = String(n == null ? '' : n).replace(/[^\d]/g, '').slice(0, 10);
    if (!digits) return;
    s.guesses[team] = Number(digits);
    this.note('locked', { team });
    if (s.guesses.every((g) => g != null)) this.reveal();
  }

  change(team) {
    const s = this.s;
    if (s.phase !== 'question' || team == null || s.guesses[team] == null) return;
    s.guesses[team] = null;
    this.note('changed', { team });
  }

  reveal() {
    const s = this.s;
    const a = this.bank[s.order[s.qi]].a;
    const g = s.guesses;
    const off = g.map((x) => (x == null ? null : Math.abs(x - a)));
    let winner = null;
    if (off[0] != null && off[1] != null) winner = off[0] === off[1] ? 'tie' : off[0] < off[1] ? 0 : 1;
    else if (off[0] != null) winner = 0;
    else if (off[1] != null) winner = 1;
    const given = g.filter((x) => x != null);
    let hint = null;
    if (given.length) {
      if (given.includes(a)) hint = 'exact';
      else if (a > Math.max(...given)) hint = 'higher';
      else if (a < Math.min(...given)) hint = 'lower';
      else hint = 'between';
    }
    const pts = [0, 1].map((i) => ((winner === i || winner === 'tie') ? POINTS + (off[i] === 0 ? BONUS : 0) : 0));
    s.result = { winner, off, hint, pts, both: given.length === 2 };
    // nobody guessed: nothing to tease, go straight to the answer
    Object.assign(s, { phase: 'reveal', deadline: null, stage: given.length ? 0 : 2, stageAt: given.length ? this.now() + 2600 : null });
    this.note('reveal');
  }

  next() {
    const s = this.s;
    if (s.phase === 'lobby' || s.phase === 'gameOver') { this.start(); return; }
    if (s.phase !== 'reveal' || s.stage < 2) return;
    if (s.qi + 1 < PER_GAME) { s.qi++; this.ask(); return; }
    Object.assign(s, { phase: 'gameOver', result: null, stage: 0 });
    this.note('gameOver');
  }

  tick() {
    const s = this.s;
    const t = this.now();
    if (s.phase === 'question' && s.deadline && t >= s.deadline) { this.reveal(); return true; }
    if (s.phase === 'reveal' && s.stageAt && t >= s.stageAt) {
      if (s.stage === 0) {
        s.stage = 1; s.stageAt = t + 3000;
        this.note('hint');
      } else {
        s.stage = 2; s.stageAt = null;
        s.result.pts.forEach((p, i) => { s.teams[i].score += p; });
        this.note('answer', { winner: s.result.winner });
      }
      return true;
    }
    return false;
  }

  act(a, p) {
    p = p || {};
    const s = this.s;
    const team = p.team === 0 || p.team === 1 ? p.team : null;
    switch (a) {
      case 'name': { const n = clean(p.name, 22); if (team != null && n) s.teams[team].name = n; break; }
      case 'next': if (p.at == null || p.at === s.eventId) this.next(); break;
      case 'guess': this.guess(team, p.n); break;
      case 'change': this.change(team); break;
      case 'newGame':
        s.teams.forEach((t) => { t.score = 0; });
        Object.assign(s, { phase: 'lobby', qi: 0, order: [], guesses: [null, null], deadline: null, stage: 0, stageAt: null, result: null });
        this.note('newGame');
        break;
      default:
    }
  }

  // A family's number goes only to that family's own devices until the reveal,
  // and the real answer stays here until its moment.
  view(referee, client) {
    const s = this.s;
    const t = this.now();
    const q = s.order.length ? this.bank[s.order[s.qi]] : null;
    const asking = s.phase === 'question';
    const showing = s.phase === 'reveal';
    const v = {
      game: 'guess', phase: s.phase, teams: s.teams, qn: s.qi + 1, total: PER_GAME,
      q: (asking || showing) && q ? q.q : null,
      unit: (asking || showing) && q ? (q.unit || '') : '',
      year: !!(q && q.year),
      locked: s.guesses.map((g) => g != null),
      timeLeft: asking ? Math.max(0, s.deadline - t) : null,
      stage: showing ? s.stage : null,
      event: s.event,
    };
    if (asking && client && client.role === 'team' && (client.team === 0 || client.team === 1)) v.mine = s.guesses[client.team];
    if (showing) {
      v.guesses = s.guesses;
      if (s.stage >= 1) v.hint = s.result.hint;
      if (s.stage >= 2) { v.answer = q.a; v.note = q.note || ''; v.result = s.result; }
      v.both = s.result.both;
    }
    v.nextLabel = null;
    if (s.phase === 'lobby') v.nextLabel = 'Start the game';
    if (showing && s.stage >= 2) v.nextLabel = s.qi + 1 < PER_GAME ? 'Next question' : 'Final scores';
    if (s.phase === 'gameOver') v.nextLabel = 'Play again';
    v.winner = null;
    if (s.phase === 'gameOver') v.winner = s.teams[0].score === s.teams[1].score ? 'draw' : (s.teams[1].score > s.teams[0].score ? 1 : 0);
    return v;
  }
}

module.exports = { GuessGame, PER_GAME };
