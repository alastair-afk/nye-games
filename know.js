'use strict';
// Family Mind Readers - how well do you know each other?
//
// Each round has one kind of person in the hot seat (Mum, Dad, then the kids).
// For every question, in both families at once: the person in the hot seat
// answers about themselves in secret, then the rest guess what they said.
// A match scores. The last question of a round is typed, and the other
// family judges whether the two answers match.

const { tokens } = require('./match');

const ROLES = ['mum', 'dad', 'child'];
const POINTS = { mc: 10, open: 20 };
const clean = (t, n) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n || 40);

// "Mum:mum,Dad:dad,Ben:child|Mum:mum,Dad:dad,Max:child" -> two member lists
function parseFamilies(str) {
  if (!str) return [];
  return String(str).split('|').slice(0, 2).map((fam) => fam.split(',').map((p) => {
    const [name, role] = p.split(':').map((x) => (x || '').trim());
    return { name: clean(name, 14), role: ROLES.includes(role) ? role : 'child' };
  }).filter((m) => m.name));
}

class KnowGame {
  constructor(bank, opts = {}) {
    this.bank = bank;
    this.now = opts.now || (() => Date.now());
    this.random = opts.random || Math.random;
    const names = opts.teamNames || ['Team One', 'Team Two'];
    const fam = opts.families || [];
    const standard = () => [{ name: 'Mum', role: 'mum' }, { name: 'Dad', role: 'dad' }, { name: 'Kid', role: 'child' }];
    this.s = {
      phase: 'lobby',
      teams: [0, 1].map((i) => ({ name: names[i], score: 0, members: fam[i] && fam[i].length ? fam[i] : standard() })),
      settings: { perRound: 5, auto: true },
      rounds: [], round: 0, qn: 0, q: null, turns: null, shown: [0, 0],
      event: null, eventId: 0, autoAt: null, autoSig: '', used: {},
    };
  }

  ev(kind, extra) { this.s.event = { id: ++this.s.eventId, kind, ...(extra || {}) }; }

  pick(group, type) {
    const s = this.s;
    const key = group + '.' + type;
    const pool = this.bank[group][type];
    let used = s.used[key] || [];
    let free = pool.map((_, i) => i).filter((i) => !used.includes(i));
    if (!free.length) { used = []; free = pool.map((_, i) => i); }
    const i = free[Math.floor(this.random() * free.length)];
    used.push(i);
    s.used[key] = used;
    return pool[i];
  }

  // ---------- flow ----------
  start() {
    const s = this.s;
    s.rounds = ROLES.filter((r) => s.teams.every((t) => t.members.some((m) => m.role === r)));
    if (!s.rounds.length) { this.ev('needMembers'); return; }
    s.teams.forEach((t) => { t.score = 0; });
    s.round = 0; s.qn = 0; s.q = null; s.turns = null;
    s.phase = 'roundIntro';
    this.ev('roundIntro');
  }

  newGame() {
    const s = this.s;
    s.teams.forEach((t) => { t.score = 0; });
    Object.assign(s, { phase: 'lobby', rounds: [], round: 0, qn: 0, q: null, turns: null, shown: [0, 0] });
    this.ev('newGame');
  }

  loadQuestion() {
    const s = this.s;
    const role = s.rounds[s.round];
    const type = s.qn === s.settings.perRound - 1 ? 'open' : 'mc';
    const item = this.pick(role === 'child' ? 'child' : 'parent', type);
    s.q = type === 'mc' ? { type, text: item.q, options: item.o.slice() } : { type, text: item };
    s.turns = s.teams.map((t) => {
      const subjects = t.members.filter((m) => m.role === role);
      const subject = subjects[s.qn % subjects.length];
      let guessers = t.members.filter((m) => (role === 'child' ? m.role !== 'child' : m.role === 'child'));
      if (!guessers.length) guessers = t.members.filter((m) => m !== subject);
      return { subject: subject.name, guessers: guessers.map((m) => m.name), said: null, guess: null, result: null, points: 0 };
    });
    s.shown = [0, 0];
    s.phase = 'answer';
    this.ev('question');
  }

  afterQuestion() {
    const s = this.s;
    s.qn++;
    if (s.qn < s.settings.perRound) { this.loadQuestion(); return; }
    s.qn = 0; s.round++;
    s.q = null; s.turns = null;
    if (s.round < s.rounds.length) { s.phase = 'roundIntro'; this.ev('roundIntro'); return; }
    s.phase = 'gameOver';
    this.ev('gameOver');
  }

  // The families take turns to be revealed first.
  order() {
    const first = (this.s.round + this.s.qn) % 2;
    return [first, 1 - first];
  }

  // Which family the reveal is working on, or -1 when both are finished.
  revealing() {
    const s = this.s;
    if (!s.turns) return -1;
    for (const i of this.order()) if (s.shown[i] < 2 || s.turns[i].result == null) return i;
    return -1;
  }

  // Who has to judge right now (a typed question, both answers on screen), or null.
  judging() {
    const s = this.s;
    if (s.phase !== 'reveal') return null;
    const i = this.revealing();
    return i >= 0 && s.shown[i] === 2 && s.turns[i].result == null ? 1 - i : null;
  }

  finalize(i, ok) {
    const s = this.s;
    const t = s.turns[i];
    t.result = !!ok;
    t.points = ok ? POINTS[s.q.type] : 0;
    s.teams[i].score += t.points;
    this.ev(ok ? 'match' : 'miss', { team: i, points: t.points });
  }

  revealStep() {
    const s = this.s;
    const i = this.revealing();
    if (i < 0 || s.shown[i] >= 2) return;
    s.shown[i]++;
    const t = s.turns[i];
    if (s.shown[i] === 1) { this.ev('said', { team: i }); return; }
    if (t.said == null || t.guess == null) { this.finalize(i, false); return; }
    if (s.q.type === 'mc') { this.finalize(i, t.said === t.guess); return; }
    const a = tokens(t.said).join(' ');
    const b = tokens(t.guess).join(' ');
    if (a && a === b) this.finalize(i, true);
    else this.ev('judge', { team: i, judges: 1 - i });
  }

  next() {
    const s = this.s;
    switch (s.phase) {
      case 'lobby': case 'gameOver': this.start(); break;
      case 'roundIntro': this.loadQuestion(); break;
      case 'reveal':
        if (this.revealing() < 0) this.afterQuestion();
        else this.revealStep();
        break;
      default:
    }
  }

  nextLabel() {
    const s = this.s;
    switch (s.phase) {
      case 'lobby': return 'Start the game';
      case 'roundIntro': return 'First question';
      case 'reveal':
        if (this.revealing() >= 0) return this.judging() == null ? 'Reveal' : null;
        if (s.qn < s.settings.perRound - 1) return 'Next question';
        return s.round < s.rounds.length - 1 ? 'Next round' : 'Final scores';
      case 'gameOver': return 'Play again';
      default: return null;
    }
  }

  // ---------- what the families do ----------
  value(v) {
    const q = this.s.q;
    if (q.type === 'mc') {
      const n = Number(v);
      return Number.isInteger(n) && n >= 0 && n < q.options.length ? n : null;
    }
    return clean(v) || null;
  }

  said(team, v) {
    const s = this.s;
    if (s.phase !== 'answer' || team == null) return;
    const t = s.turns[team];
    const val = this.value(v);
    if (t.said != null || val == null) return;
    t.said = val;
    this.ev('lock', { team, who: 'subject' });
  }

  guess(team, v) {
    const s = this.s;
    if (s.phase !== 'answer' || team == null) return;
    const t = s.turns[team];
    const val = this.value(v);
    if (t.said == null || t.guess != null || val == null) return;
    t.guess = val;
    this.ev('lock', { team, who: 'guessers' });
    if (s.turns.every((x) => x.said != null && x.guess != null)) { s.phase = 'reveal'; this.ev('reveal'); }
  }

  redo(team) {
    const s = this.s;
    if (s.phase !== 'answer' || team == null) return;
    s.turns[team].said = null;
    s.turns[team].guess = null;
    this.ev('redo', { team });
  }

  judge(team, ok) {
    if (team == null || this.judging() !== team) return;
    this.finalize(1 - team, !!ok);
  }

  // Put a result right after the fact (a mis-tap by the judges, say).
  flip(team) {
    const s = this.s;
    if (s.phase !== 'reveal' || team == null || !s.turns || s.turns[team].result == null) return;
    const t = s.turns[team];
    s.teams[team].score -= t.points;
    t.result = !t.result;
    t.points = t.result ? POINTS[s.q.type] : 0;
    s.teams[team].score += t.points;
    this.ev('flip', { team });
  }

  skip() {
    const s = this.s;
    if (s.phase !== 'answer') return;
    this.loadQuestion();
  }

  setMembers(team, list) {
    const s = this.s;
    if (s.phase !== 'lobby' || team == null || !Array.isArray(list)) return;
    const out = list.slice(0, 8).map((m) => ({
      name: clean(m && m.name, 14),
      role: m && ROLES.includes(m.role) ? m.role : 'child',
    })).filter((m) => m.name);
    if (out.length >= 2) s.teams[team].members = out;
  }

  // ---------- moving itself along ----------
  autoDelay() {
    const s = this.s;
    if (!s.settings.auto) return null;
    if (s.phase === 'roundIntro') return 6000;
    if (s.phase === 'reveal') {
      const i = this.revealing();
      if (i < 0 || s.shown[i] === 2) return null;
      if (s.shown[i] === 0) return i === this.order()[0] ? 1800 : 3400;
      return 2600;
    }
    return null;
  }

  plan() {
    const s = this.s;
    const sig = [s.phase, s.round, s.qn, s.settings.auto, s.shown.join(','),
      s.turns ? s.turns.map((t) => t.result).join(',') : ''].join('|');
    if (sig === s.autoSig) return;
    s.autoSig = sig;
    const d = this.autoDelay();
    s.autoAt = d == null ? null : this.now() + d;
  }

  tick() {
    const s = this.s;
    if (!s.autoAt || this.now() < s.autoAt) return false;
    s.autoAt = null;
    this.next();
    this.plan();
    return true;
  }

  act(a, p) {
    p = p || {};
    const s = this.s;
    const team = p.team === 0 || p.team === 1 ? p.team : null;
    switch (a) {
      case 'name': { const n = clean(p.name, 22); if (team != null && n) s.teams[team].name = n; break; }
      case 'members': this.setMembers(team, p.members); break;
      case 'settings': {
        const n = Number(p.perRound);
        if ([3, 4, 5, 6].includes(n) && s.phase === 'lobby') s.settings.perRound = n;
        if (typeof p.auto === 'boolean') s.settings.auto = p.auto;
        break;
      }
      // `at` is the last thing the presser saw, so a double tap can't skip a step.
      case 'next': if (p.at == null || p.at === s.eventId) this.next(); break;
      case 'force': if (s.phase === 'answer') { s.phase = 'reveal'; this.ev('reveal'); } break;
      case 'said': this.said(team, p.value); break;
      case 'guess': this.guess(team, p.value); break;
      case 'redo': this.redo(team); break;
      case 'judge': this.judge(team, p.ok); break;
      case 'flip': this.flip(team); break;
      case 'skip': this.skip(); break;
      case 'newGame': this.newGame(); break;
      default:
    }
    this.plan();
  }

  // ---------- what the screens see (secret answers stay out until revealed) ----------
  view() {
    const s = this.s;
    const live = s.phase === 'answer' || s.phase === 'reveal';
    let winner = null;
    if (s.phase === 'gameOver') {
      winner = s.teams[0].score === s.teams[1].score ? 'draw' : (s.teams[1].score > s.teams[0].score ? 1 : 0);
    }
    return {
      game: 'know', phase: s.phase, teams: s.teams, settings: s.settings,
      rounds: s.rounds, round: s.round, role: s.rounds[s.round] || null, qn: s.qn,
      q: live && s.q ? s.q : null, points: s.q ? POINTS[s.q.type] : 0,
      turns: live && s.turns ? s.turns.map((t, i) => ({
        subject: t.subject, guessers: t.guessers,
        hasSaid: t.said != null, hasGuess: t.guess != null,
        said: s.phase === 'reveal' && s.shown[i] >= 1 ? t.said : null,
        guess: s.phase === 'reveal' && s.shown[i] >= 2 ? t.guess : null,
        shown: s.phase === 'reveal' ? s.shown[i] : 0,
        result: t.result, points: t.points,
      })) : null,
      judging: this.judging(), done: s.phase === 'reveal' && this.revealing() < 0,
      nextLabel: this.nextLabel(), auto: !!s.autoAt, event: s.event, winner,
    };
  }
}

module.exports = { KnowGame, parseFamilies, POINTS };
