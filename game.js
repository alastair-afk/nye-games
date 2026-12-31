'use strict';
// Midnight Showdown - the rules of the game, with no web code in here.
//
// A game:   lobby -> rounds -> gameOver -> (optional) the Midnight Dash final
// A round:  roundIntro -> faceoff (buzz in) -> decide (play or pass)
//           -> play (three strikes) -> steal -> roundEnd

const { bestMatch, tokens } = require('./match');

const FINAL_TARGET = 200;
const FINAL_SECONDS = [40, 50];
const FINAL_COUNT = 5;
const UNDO_DEPTH = 40;

function prep(list, prefix) {
  return list.map((q, i) => ({
    id: prefix + i,
    text: q.q,
    src: q.src || '',
    answers: q.a
      .map(([text, points, aliases]) => ({
        text,
        points,
        aliases: aliases ? aliases.split(',').map((x) => x.trim()).filter(Boolean) : [],
      }))
      .sort((a, b) => b.points - a.points),
  }));
}

const clean = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, 60);

class Game {
  constructor(bank, opts = {}) {
    this.rounds = prep(bank.rounds, 'r');
    this.finals = prep(bank.final, 'f');
    this.now = opts.now || (() => Date.now());
    this.random = opts.random || Math.random;
    this.history = [];
    const names = opts.teamNames || ['Team One', 'Team Two'];
    this.s = {
      phase: 'lobby',
      teams: [{ name: names[0], score: 0 }, { name: names[1], score: 0 }],
      settings: { rounds: 4, timer: 30, auto: true },
      round: 0, mult: 1, tiebreak: false,
      q: null, strikes: 0, control: null, turn: null, face: null,
      deadline: null, timerTotal: 0, autoAt: null, autoSig: '',
      event: null, eventId: 0,
      roundWinner: null, roundPoints: 0,
      final: null, used: [], usedFinal: [],
    };
  }

  // ---------- helpers ----------
  ev(kind, extra) { this.s.event = { id: ++this.s.eventId, kind, ...(extra || {}) }; }

  arm(seconds) {
    const s = this.s;
    const secs = seconds == null ? s.settings.timer : seconds;
    s.timerTotal = secs;
    s.deadline = secs > 0 ? this.now() + secs * 1000 : null;
  }

  disarm() { this.s.deadline = null; }

  pick(pool, usedKey, n) {
    const s = this.s;
    let free = pool.filter((q) => !s[usedKey].includes(q.id));
    if (free.length < n) { s[usedKey] = []; free = pool.slice(); }
    const out = [];
    for (let i = 0; i < n; i++) {
      const q = free.splice(Math.floor(this.random() * free.length), 1)[0];
      s[usedKey].push(q.id);
      out.push(q);
    }
    return out;
  }

  pot() {
    const s = this.s;
    if (!s.q) return 0;
    return s.mult * s.q.answers.reduce((n, a) => n + (a.revealed && a.by !== 'end' ? a.points : 0), 0);
  }

  leader() { return this.s.teams[1].score > this.s.teams[0].score ? 1 : 0; }
  tied() { return this.s.teams[0].score === this.s.teams[1].score; }

  // Early rounds are single points, the later half are double.
  multiplier(round, total) { return round > Math.ceil(total / 2) ? 2 : 1; }

  // ---------- flow ----------
  start() {
    const s = this.s;
    s.teams.forEach((t) => { t.score = 0; });
    s.round = 0; s.tiebreak = false; s.final = null;
    this.nextRound();
  }

  newGame() {
    const s = this.s;
    s.teams.forEach((t) => { t.score = 0; });
    Object.assign(s, {
      phase: 'lobby', round: 0, mult: 1, tiebreak: false, q: null, strikes: 0, control: null,
      turn: null, face: null, deadline: null, roundWinner: null, roundPoints: 0, final: null,
    });
    this.ev('newGame');
  }

  nextRound() {
    const s = this.s;
    if (s.round >= s.settings.rounds) {
      if (!this.tied()) {
        s.phase = 'gameOver'; s.turn = null; this.disarm();
        this.ev('gameOver', { winner: this.leader() });
        return;
      }
      s.tiebreak = true;
    }
    s.round++;
    s.mult = s.tiebreak ? 1 : this.multiplier(s.round, s.settings.rounds);
    this.loadQuestion();
    this.ev('roundIntro');
  }

  loadQuestion() {
    const s = this.s;
    const q = this.pick(this.rounds, 'used', 1)[0];
    s.q = {
      id: q.id, text: q.text, src: q.src,
      answers: q.answers.map((a) => ({ text: a.text, points: a.points, aliases: a.aliases, revealed: false, by: null })),
    };
    s.strikes = 0; s.control = null; s.turn = null; s.face = null;
    s.roundWinner = null; s.roundPoints = 0;
    s.phase = 'roundIntro';
    this.disarm();
  }

  skipQuestion() {
    const s = this.s;
    if (!['roundIntro', 'faceoff', 'decide', 'play', 'steal'].includes(s.phase)) return;
    this.loadQuestion();
    this.ev('roundIntro', { swapped: true });
  }

  next() {
    const s = this.s;
    const f = s.final;
    switch (s.phase) {
      case 'lobby': this.start(); break;
      case 'roundIntro':
        s.phase = 'faceoff'; s.face = { first: null, cycle: [] }; s.turn = null;
        this.ev('question');
        break;
      case 'roundEnd': {
        // Turn over what nobody found, lowest first, then move on.
        let i = -1;
        s.q.answers.forEach((a, k) => { if (!a.revealed) i = k; });
        if (i >= 0) {
          s.q.answers[i].revealed = true; s.q.answers[i].by = 'end';
          this.ev('reveal', { idx: i });
        } else this.nextRound();
        break;
      }
      case 'finalIntro': s.phase = 'finalReady'; this.ev('finalReady'); break;
      case 'finalReady': this.finalGo(null); break;
      case 'finalReveal': {
        const run = f.runs[f.player];
        if (run.revealed < FINAL_COUNT) {
          const a = run.answers[run.revealed++];
          f.total += a.points;
          if (f.total >= f.target) { s.phase = 'finalDone'; f.win = true; this.ev('jackpot', { points: a.points }); }
          else this.ev(a.points > 0 ? 'finalHit' : 'finalMiss', { points: a.points, n: run.revealed - 1, player: f.player });
        } else if (f.player === 0) {
          f.player = 1; f.cur = 0; s.phase = 'finalReady'; this.ev('finalReady');
        } else { s.phase = 'finalDone'; f.win = false; this.ev('finalLose'); }
        break;
      }
      default:
    }
  }

  nextLabel() {
    const s = this.s;
    const f = s.final;
    switch (s.phase) {
      case 'lobby': return 'Start the game';
      case 'roundIntro': return 'Show the question';
      case 'roundEnd':
        if (s.q.answers.some((a) => !a.revealed)) return 'Reveal the rest';
        if (s.round < s.settings.rounds) return 'Next round';
        return this.tied() ? 'Tiebreak round' : 'Final scores';
      case 'finalIntro': return 'Bring on player 1';
      case 'finalReady': return 'Start the clock';
      case 'finalReveal':
        if (f.runs[f.player].revealed < FINAL_COUNT) return 'Reveal answer ' + (f.runs[f.player].revealed + 1);
        return f.player === 0 ? 'Bring on player 2' : 'The result';
      default: return null;
    }
  }

  // ---------- a round ----------
  buzz(team) {
    const s = this.s;
    if (s.phase !== 'faceoff' || team == null || s.face.first != null) return;
    s.face.first = team; s.turn = team;
    this.arm();
    this.ev('buzz', { team });
  }

  answer(team, text) {
    const s = this.s;
    text = clean(text);
    if (!text || team == null || team !== s.turn) return;
    if (!['faceoff', 'play', 'steal'].includes(s.phase)) return;
    const idx = bestMatch(text, s.q.answers, (i) => !s.q.answers[i].revealed);
    this.resolve(team, idx, text, 'wrong');
  }

  // One attempt by `team`: idx is the answer it matched, or -1 for a miss.
  resolve(team, idx, text, missKind) {
    const s = this.s;
    const A = s.q.answers;
    const other = 1 - team;
    if (idx >= 0 && A[idx].revealed) { this.ev('dupe', { team, text, idx }); return; }

    if (idx >= 0) { A[idx].revealed = true; A[idx].by = team; }
    const hit = idx >= 0;
    const allOut = A.every((a) => a.revealed);

    if (s.phase === 'faceoff') {
      const cyc = s.face.cycle;
      cyc.push({ team, idx });
      let winner = null;
      if (cyc.length === 1) {
        if (idx === 0 || allOut) winner = team;
      } else {
        const [a, b] = cyc;
        if (a.idx < 0 && b.idx < 0) s.face.cycle = [];          // both missed: go again
        else if (a.idx < 0) winner = b.team;
        else if (b.idx < 0) winner = a.team;
        else winner = b.idx < a.idx ? b.team : a.team;           // higher on the board wins
      }
      this.ev(hit ? 'correct' : missKind, { team, text, idx, points: hit ? A[idx].points : 0 });
      if (winner == null) { s.turn = cyc.length === 1 ? other : cyc[0].team; this.arm(); }
      else if (allOut) this.endRound(winner);
      else { s.phase = 'decide'; s.turn = winner; this.disarm(); }
      return;
    }

    if (s.phase === 'play') {
      if (hit) {
        this.ev('correct', { team, text, idx, points: A[idx].points });
        if (allOut) this.endRound(s.control); else this.arm();
      } else {
        s.strikes++;
        this.ev(missKind, { team, text, strikes: s.strikes });
        if (s.strikes >= 3) { s.phase = 'steal'; s.turn = 1 - s.control; }
        this.arm();
      }
      return;
    }

    if (s.phase === 'steal') {
      this.ev(hit ? 'correct' : missKind, { team, text, idx, points: hit ? A[idx].points : 0, steal: true });
      this.endRound(hit ? team : s.control);
    }
  }

  decide(team, choice) {
    const s = this.s;
    if (s.phase !== 'decide' || team == null || team !== s.turn) return;
    if (choice !== 'play' && choice !== 'pass') return;
    s.control = choice === 'play' ? team : 1 - team;
    s.turn = s.control; s.strikes = 0; s.phase = 'play';
    this.arm();
    this.ev(choice, { team });
  }

  endRound(winner) {
    const s = this.s;
    s.roundWinner = winner;
    s.roundPoints = this.pot();
    s.teams[winner].score += s.roundPoints;
    s.phase = 'roundEnd'; s.turn = null;
    this.disarm();
  }

  // ---------- referee ----------
  award(idx) {
    const s = this.s;
    if (!s.q || !s.q.answers[idx] || s.turn == null) return;
    if (!['faceoff', 'play', 'steal'].includes(s.phase)) return;
    this.resolve(s.turn, idx, s.q.answers[idx].text, 'wrong');
  }

  strike() {
    const s = this.s;
    if (s.turn == null || !['faceoff', 'play', 'steal'].includes(s.phase)) return;
    this.resolve(s.turn, -1, '', 'wrong');
  }

  setControl(team) {
    const s = this.s;
    if (team == null || !['faceoff', 'decide', 'play', 'steal'].includes(s.phase)) return;
    s.control = team; s.turn = team; s.phase = 'play';
    this.arm();
    this.ev('control', { team });
  }

  adjustScore(team, delta) {
    const s = this.s;
    delta = Math.round(Number(delta));
    if (team == null || !Number.isFinite(delta)) return;
    s.teams[team].score = Math.max(0, s.teams[team].score + delta);
    this.ev('score', { team });
  }

  undo() {
    if (!this.history.length) return;
    const eid = this.s.eventId;
    this.s = JSON.parse(this.history.pop());
    this.s.eventId = eid;
    if (this.s.deadline) this.arm(this.s.timerTotal);
    this.s.autoSig = '';
    this.ev('undo');
  }

  // ---------- the Midnight Dash final ----------
  startFinal() {
    const s = this.s;
    if (!['gameOver', 'finalDone', 'lobby'].includes(s.phase)) return;
    const qs = this.pick(this.finals, 'usedFinal', FINAL_COUNT).map((q) => ({
      text: q.text,
      answers: q.answers.map((a) => ({ text: a.text, points: a.points, aliases: a.aliases })),
    }));
    const run = () => ({ revealed: 0, answers: qs.map(() => ({ text: '', idx: -1, points: 0, done: false })) });
    const team = s.final && s.phase === 'finalDone' ? s.final.team : this.leader();
    s.final = { team, target: FINAL_TARGET, qs, runs: [run(), run()], player: 0, cur: 0, total: 0, win: null };
    s.phase = 'finalIntro'; s.turn = null;
    this.disarm();
    this.ev('finalIntro');
  }

  finalGo(team) {
    const s = this.s;
    const f = s.final;
    if (s.phase !== 'finalReady' || (team != null && team !== f.team)) return;
    s.phase = 'finalRun'; f.cur = 0;
    this.arm(FINAL_SECONDS[f.player]);
    this.ev('finalGo');
  }

  finalAnswer(team, text) {
    const s = this.s;
    const f = s.final;
    text = clean(text);
    if (s.phase !== 'finalRun' || team !== f.team || !text) return;
    const slot = f.runs[f.player].answers[f.cur];
    if (slot.done) return;
    const q = f.qs[f.cur];
    const idx = bestMatch(text, q.answers);
    if (f.player === 1) {
      const first = f.runs[0].answers[f.cur];
      const same = (idx >= 0 && idx === first.idx)
        || (first.text && tokens(first.text).join(' ') === tokens(text).join(' '));
      if (same) { this.ev('dupe', { team, text, final: true }); return; }
    }
    Object.assign(slot, { text, idx, points: idx >= 0 ? q.answers[idx].points : 0, done: true });
    this.ev('finalIn', { team, n: f.cur });
    this.finalAdvance(true);
  }

  finalPass(team) {
    const s = this.s;
    if (s.phase !== 'finalRun' || team !== s.final.team) return;
    this.ev('finalPass', { team });
    this.finalAdvance(false);
  }

  finalAdvance(finishIfNone) {
    const f = this.s.final;
    const A = f.runs[f.player].answers;
    for (let k = 1; k <= FINAL_COUNT; k++) {
      const i = (f.cur + k) % FINAL_COUNT;
      if (!A[i].done) { f.cur = i; return; }
    }
    if (finishIfNone) this.finishRun();
  }

  finishRun() {
    const s = this.s;
    s.final.runs[s.final.player].answers.forEach((a) => { a.done = true; });
    s.phase = 'finalReveal';
    this.disarm();
    this.ev('finalStop');
  }

  finalFix(player, qi, idx) {
    const s = this.s;
    const f = s.final;
    if (!f || !f.runs[player] || !f.qs[qi]) return;
    const slot = f.runs[player].answers[qi];
    const a = f.qs[qi].answers[idx];
    slot.idx = a ? idx : -1;
    slot.points = a ? a.points : 0;
    f.total = f.runs.reduce((n, r) => n + r.answers.slice(0, r.revealed).reduce((m, x) => m + x.points, 0), 0);
    if (s.phase === 'finalReveal' && f.total >= f.target) { s.phase = 'finalDone'; f.win = true; }
    else if (s.phase === 'finalDone') f.win = f.total >= f.target;
    this.ev('fix');
  }

  // ---------- the game moves itself along where nobody needs to decide ----------
  // How long to wait before pressing "next" by itself, or null to wait for a person.
  autoDelay() {
    const s = this.s;
    if (!s.settings.auto) return null;
    if (s.phase === 'roundIntro') return 4500;
    if (s.phase === 'roundEnd') {
      if (!s.q.answers.some((a) => !a.revealed)) return null;
      return s.q.answers.some((a) => a.by === 'end') ? 1800 : 4000;
    }
    if (s.phase === 'finalReveal') {
      const f = s.final;
      const n = f.runs[f.player].revealed;
      if (n < FINAL_COUNT) return n === 0 ? 2600 : 2900;
      return f.player === 1 ? 2600 : null;
    }
    return null;
  }

  plan() {
    const s = this.s;
    const f = s.final;
    const sig = [s.phase, s.round, s.settings.auto, s.q ? s.q.answers.filter((a) => a.revealed).length : 0,
      f ? f.player + ':' + f.runs[f.player].revealed : ''].join('|');
    if (sig === s.autoSig) return;
    s.autoSig = sig;
    const d = this.autoDelay();
    s.autoAt = d == null ? null : this.now() + d;
  }

  // ---------- the clock ----------
  tick() {
    const s = this.s;
    if (s.autoAt && this.now() >= s.autoAt) {
      const was = JSON.stringify(s);
      s.autoAt = null;
      this.next();
      this.remember(was);
      this.plan();
      return true;
    }
    if (!s.deadline || this.now() < s.deadline) return false;
    const before = JSON.stringify(s);
    if (['faceoff', 'play', 'steal'].includes(s.phase) && s.turn != null) this.resolve(s.turn, -1, '', 'timeout');
    else if (s.phase === 'finalRun') this.finishRun();
    else this.disarm();
    this.remember(before);
    this.plan();
    return true;
  }

  remember(before) {
    this.history.push(before);
    if (this.history.length > UNDO_DEPTH) this.history.shift();
  }

  // ---------- one way in for every button press ----------
  act(a, p) {
    this.doAct(a, p);
    this.plan();
  }

  doAct(a, p) {
    p = p || {};
    const s = this.s;
    const team = p.team === 0 || p.team === 1 ? p.team : null;
    const before = JSON.stringify(s);
    switch (a) {
      case 'name': {
        const name = clean(p.name).slice(0, 22);
        if (team != null && name) s.teams[team].name = name;
        return;
      }
      case 'settings': {
        const r = Number(p.rounds);
        const t = Number(p.timer);
        if ([2, 3, 4, 5, 6, 8].includes(r)) s.settings.rounds = r;
        if (typeof p.auto === 'boolean') s.settings.auto = p.auto;
        if ([0, 20, 30, 45, 60].includes(t)) {
          s.settings.timer = t;
          if (s.deadline && s.phase !== 'finalRun') this.arm();
        }
        return;
      }
      case 'undo': this.undo(); return;
      case 'next': this.next(); break;
      case 'buzz': this.buzz(team); break;
      case 'answer': this.answer(team, p.text); break;
      case 'decide': this.decide(team, p.choice); break;
      case 'skip': this.skipQuestion(); break;
      case 'newGame': this.newGame(); break;
      case 'final': this.startFinal(); break;
      case 'finalGo': this.finalGo(team); break;
      case 'finalAnswer': this.finalAnswer(team, p.text); break;
      case 'finalPass': this.finalPass(team); break;
      case 'award': this.award(Number(p.idx)); break;
      case 'strike': this.strike(); break;
      case 'control': this.setControl(team); break;
      case 'score': this.adjustScore(team, p.delta); break;
      case 'finalFix': this.finalFix(Number(p.player), Number(p.qi), Number(p.idx)); break;
      default: return;
    }
    if (JSON.stringify(this.s) !== before) this.remember(before);
  }

  // ---------- what each screen is allowed to see ----------
  view(referee) {
    const s = this.s;
    const o = {
      phase: s.phase, teams: s.teams, settings: s.settings,
      round: s.round, mult: s.mult, tiebreak: s.tiebreak,
      strikes: s.strikes, control: s.control, turn: s.turn,
      timeLeft: s.deadline ? Math.max(0, s.deadline - this.now()) : null, timerTotal: s.timerTotal,
      event: s.event, roundWinner: s.roundWinner, roundPoints: s.roundPoints,
      pot: this.pot(), count: s.q ? s.q.answers.length : 0, q: null,
      nextLabel: this.nextLabel(), winner: s.phase === 'gameOver' ? this.leader() : null,
      canUndo: this.history.length > 0, final: null, auto: !!s.autoAt,
    };
    if (s.q && (referee || s.phase !== 'roundIntro')) {
      o.q = {
        text: s.q.text, src: s.q.src || '',
        answers: s.q.answers.map((a) => (a.revealed || referee
          ? { text: a.text, points: a.points, revealed: a.revealed, by: a.by } : null)),
      };
    }
    if (s.final) o.final = this.finalView(referee);
    return o;
  }

  finalView(referee) {
    const s = this.s;
    const f = s.final;
    const secret = f.player === 0 && ['finalIntro', 'finalReady'].includes(s.phase);
    const covered = f.player === 1 && ['finalReady', 'finalRun'].includes(s.phase);
    const o = {
      team: f.team, target: f.target, total: f.total, player: f.player, cur: f.cur, win: f.win,
      seconds: FINAL_SECONDS[f.player],
      qs: secret && !referee ? null : f.qs.map((q) => q.text),
      runs: f.runs.map((r, pi) => ({
        revealed: r.revealed,
        answers: r.answers.map((a, i) => {
          if (pi === 0 && covered) return { hidden: true, done: a.done };
          if (i < r.revealed) return { text: a.text, points: a.points, shown: true, done: true };
          return { text: a.done ? a.text : '', done: a.done };
        }),
      })),
    };
    if (referee) {
      o.full = {
        qs: f.qs.map((q) => ({ text: q.text, answers: q.answers.map((a) => ({ text: a.text, points: a.points })) })),
        runs: f.runs.map((r) => r.answers.map((a) => ({ text: a.text, idx: a.idx, points: a.points, done: a.done }))),
      };
    }
    return o;
  }
}

module.exports = { Game, FINAL_TARGET, FINAL_SECONDS, FINAL_COUNT };
