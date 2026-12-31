'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Game } = require('../game');
const { bestMatch, tokens } = require('../match');
const bank = require('../questions.json');

const A = (list) => list.map(([text, points, aliases]) => ({ text, points, aliases: aliases ? aliases.split(',').map((x) => x.trim()) : [] }));

function mk(opts) {
  let t = 1000000;
  const g = new Game(bank, { now: () => t, random: () => 0, ...(opts || {}) });
  g.clock = (ms) => { t += ms; };
  return g;
}
// The answers of the question in play, as the referee sees them.
const board = (g) => g.s.q.answers;

test('every board answer and alias finds its own answer', () => {
  for (const group of ['rounds', 'final']) {
    for (const q of bank[group]) {
      const answers = A(q.a).sort((a, b) => b.points - a.points);
      answers.forEach((a, i) => {
        for (const word of [a.text, ...a.aliases]) {
          assert.strictEqual(bestMatch(word, answers), i, `"${word}" in "${q.q}" should be "${a.text}" but matched "${(answers[bestMatch(word, answers)] || {}).text}"`);
        }
      });
      assert.ok(answers.length >= 5 && answers.length <= (group === 'rounds' ? 8 : 10), q.q);
    }
  }
  assert.ok(bank.rounds.length >= 12 && bank.final.length >= 10);
});

test('matcher forgives plurals, typos, extra words and spacing', () => {
  const ans = A([
    ['Champagne cork', 30, 'champagne, cork, prosecco'], ['Balloon', 26, 'balloon'], ['Popcorn', 16, 'popcorn'],
    ['Ice', 9, 'ice'], ['Ice cream', 8, 'ice cream'], ['Keys', 5, 'key'], ['Gaming', 3, 'game, gaming'], ['Dancing', 2, 'dance'],
  ]);
  const m = (g) => { const i = bestMatch(g, ans); return i < 0 ? null : ans[i].text; };
  assert.strictEqual(m('a glass of CHAMPAGNE!'), 'Champagne cork');
  assert.strictEqual(m('champane'), 'Champagne cork');
  assert.strictEqual(m('balloons'), 'Balloon');
  assert.strictEqual(m('ballon'), 'Balloon');
  assert.strictEqual(m('pop corn'), 'Popcorn');
  assert.strictEqual(m('ice'), 'Ice');
  assert.strictEqual(m('icecream'), 'Ice cream');
  assert.strictEqual(m('an ice cream'), 'Ice cream');
  assert.strictEqual(m('my keys'), 'Keys');
  assert.strictEqual(m('games'), 'Gaming');
  assert.strictEqual(m('dancing'), 'Dancing');
  assert.strictEqual(m('mice'), null);
  assert.strictEqual(m('sausages'), null);
  assert.strictEqual(m('   '), null);
  assert.deepStrictEqual(tokens("I'm hungry"), ['hungri']);
});

test('a guess naming two things takes the one still hidden', () => {
  const ans = A([['Champagne', 30, ''], ['Fireworks', 20, 'firework']]);
  assert.strictEqual(bestMatch('champagne and fireworks', ans, (i) => i !== 0), 1);
  assert.strictEqual(bestMatch('champagne and fireworks', ans, () => true), 0);
});

test('buzz-in: top answer wins control straight away', () => {
  const g = mk();
  g.act('next'); assert.strictEqual(g.s.phase, 'roundIntro');
  assert.strictEqual(g.view(false).q, null, 'question stays hidden until it is shown');
  g.act('next'); assert.strictEqual(g.s.phase, 'faceoff');
  g.act('answer', { team: 0, text: board(g)[0].text }); // nobody has buzzed
  assert.strictEqual(g.s.phase, 'faceoff');
  g.act('buzz', { team: 1 });
  g.act('buzz', { team: 0 });
  assert.strictEqual(g.s.turn, 1, 'first buzz holds');
  g.act('answer', { team: 1, text: board(g)[0].text });
  assert.strictEqual(g.s.phase, 'decide');
  assert.strictEqual(g.s.turn, 1);
  g.act('decide', { team: 0, choice: 'play' });
  assert.strictEqual(g.s.phase, 'decide', 'only the winner chooses');
  g.act('decide', { team: 1, choice: 'pass' });
  assert.strictEqual(g.s.control, 0);
  assert.strictEqual(g.s.phase, 'play');
});

test('buzz-in: other team can beat a lower answer; both missing goes round again', () => {
  const g = mk();
  g.act('next'); g.act('next');
  g.act('buzz', { team: 0 });
  g.act('answer', { team: 0, text: board(g)[2].text });
  assert.strictEqual(g.s.turn, 1);
  g.act('answer', { team: 1, text: board(g)[1].text });
  assert.strictEqual(g.s.phase, 'decide');
  assert.strictEqual(g.s.turn, 1, 'higher answer wins');

  const h = mk();
  h.act('next'); h.act('next');
  h.act('buzz', { team: 0 });
  h.act('answer', { team: 0, text: 'zzzz' });
  h.act('answer', { team: 1, text: 'qqqq' });
  assert.strictEqual(h.s.phase, 'faceoff');
  assert.strictEqual(h.s.turn, 0);
  h.act('answer', { team: 0, text: 'zzzz' });
  h.act('answer', { team: 1, text: board(h)[3].text });
  assert.strictEqual(h.s.turn, 1);
  assert.strictEqual(h.s.phase, 'decide');
});

function toPlay(g, team) {
  g.act('next'); g.act('next');
  g.act('buzz', { team });
  g.act('answer', { team, text: board(g)[0].text });
  g.act('decide', { team, choice: 'play' });
}

test('three strikes, then a successful steal takes the pot', () => {
  const g = mk();
  toPlay(g, 0);
  g.act('answer', { team: 0, text: board(g)[1].text });
  const pot = board(g)[0].points + board(g)[1].points;
  assert.strictEqual(g.view(false).pot, pot);
  g.act('answer', { team: 0, text: board(g)[1].text }); // repeat: no strike
  assert.strictEqual(g.s.strikes, 0);
  assert.strictEqual(g.s.event.kind, 'dupe');
  g.act('answer', { team: 1, text: 'nope' }); // not their turn
  assert.strictEqual(g.s.strikes, 0);
  for (const w of ['xxxx', 'yyyy', 'zzzz']) g.act('answer', { team: 0, text: w });
  assert.strictEqual(g.s.phase, 'steal');
  assert.strictEqual(g.s.turn, 1);
  g.act('answer', { team: 1, text: board(g)[2].text });
  assert.strictEqual(g.s.phase, 'roundEnd');
  assert.strictEqual(g.s.roundWinner, 1);
  assert.strictEqual(g.s.teams[1].score, pot + board(g)[2].points);
  assert.strictEqual(g.s.teams[0].score, 0);
});

test('failed steal leaves the pot with the playing team; clearing the board wins it', () => {
  const g = mk();
  toPlay(g, 1);
  for (const w of ['xxxx', 'yyyy', 'zzzz']) g.act('answer', { team: 1, text: w });
  g.act('answer', { team: 0, text: 'wwww' });
  assert.strictEqual(g.s.roundWinner, 1);
  assert.strictEqual(g.s.teams[1].score, board(g)[0].points);

  const h = mk();
  toPlay(h, 0);
  board(h).slice(1).forEach((a) => h.act('answer', { team: 0, text: a.text }));
  assert.strictEqual(h.s.phase, 'roundEnd');
  assert.strictEqual(h.s.teams[0].score, board(h).reduce((n, a) => n + a.points, 0));
  assert.strictEqual(h.view(false).nextLabel, 'Next round');
});

test('the clock gives a strike, and the referee can undo it', () => {
  const g = mk();
  toPlay(g, 0);
  assert.strictEqual(g.tick(), false);
  g.clock(31000);
  assert.strictEqual(g.tick(), true);
  assert.strictEqual(g.s.strikes, 1);
  assert.strictEqual(g.s.event.kind, 'timeout');
  g.act('undo');
  assert.strictEqual(g.s.strikes, 0);
  assert.ok(g.view(false).timeLeft > 29000, 'clock restarts after an undo');
  g.act('award', { idx: 3 });
  assert.strictEqual(board(g)[3].by, 0);
  g.act('strike');
  assert.strictEqual(g.s.strikes, 1);
});

test('hidden answers never reach the teams or the big screen', () => {
  const g = mk();
  toPlay(g, 0);
  const pub = g.view(false);
  assert.strictEqual(pub.q.answers.filter(Boolean).length, 1);
  assert.ok(!JSON.stringify(pub).includes(board(g)[1].text));
  assert.ok(JSON.stringify(g.view(true)).includes(board(g)[1].text));
});

test('a full game: doubles in the second half, leftovers revealed, winner named', () => {
  const g = mk();
  const mults = [];
  for (let r = 0; r < 4; r++) {
    toPlay(g, r % 2);
    mults.push(g.s.mult);
    for (const w of ['xxxx', 'yyyy', 'zzzz']) g.act('answer', { team: r % 2, text: w });
    g.act('answer', { team: 1 - (r % 2), text: 'wwww' });
    assert.strictEqual(g.s.phase, 'roundEnd');
    while (g.view(false).nextLabel === 'Reveal the rest') g.act('next');
    assert.ok(board(g).every((a) => a.revealed));
    if (r < 3) assert.strictEqual(g.view(false).nextLabel, 'Next round');
  }
  assert.deepStrictEqual(mults, [1, 1, 2, 2]);
  g.act('next');
  if (g.s.phase !== 'gameOver') { assert.ok(g.s.tiebreak); return; }
  assert.strictEqual(g.view(false).winner, g.leader());
});

test('the final: two players, no repeats, 200 wins', () => {
  const g = mk();
  g.s.phase = 'gameOver'; g.s.teams[1].score = 50;
  g.act('final');
  const f = () => g.s.final;
  assert.strictEqual(f().team, 1);
  assert.strictEqual(g.view(false).final.qs, null, 'questions hidden before the clock starts');
  g.act('next'); assert.strictEqual(g.s.phase, 'finalReady');
  g.act('finalGo', { team: 0 }); assert.strictEqual(g.s.phase, 'finalReady', 'only the finalists start it');
  g.act('finalGo', { team: 1 }); assert.strictEqual(g.s.phase, 'finalRun');
  g.act('finalPass', { team: 1 }); assert.strictEqual(f().cur, 1);
  for (let k = 0; k < 4; k++) g.act('finalAnswer', { team: 1, text: f().qs[f().cur].answers[0].text });
  assert.strictEqual(f().cur, 0, 'comes back to the passed question');
  g.act('finalAnswer', { team: 1, text: 'no idea at all' });
  assert.strictEqual(g.s.phase, 'finalReveal');
  const top4 = [1, 2, 3, 4].reduce((n, i) => n + f().qs[i].answers[0].points, 0);
  let guard = 0;
  while (g.s.phase === 'finalReveal' && f().player === 0 && f().runs[0].revealed < 5 && guard++ < 9) g.act('next');
  if (g.s.phase === 'finalDone') { assert.ok(top4 >= 200); return; }
  assert.strictEqual(f().total, top4);
  g.act('next'); assert.strictEqual(g.s.phase, 'finalReady'); assert.strictEqual(f().player, 1);
  const pub = g.view(false).final;
  assert.ok(pub.runs[0].answers.every((a) => a.hidden), "player 1's answers are covered for player 2");
  g.act('finalGo', { team: 1 });
  g.act('finalAnswer', { team: 1, text: f().qs[0].answers[0].text });
  assert.strictEqual(f().cur, 1);
  g.act('finalAnswer', { team: 1, text: f().qs[1].answers[0].text });
  assert.strictEqual(g.s.event.kind, 'dupe', 'same answer as player 1 is refused');
  assert.strictEqual(f().cur, 1);
  g.clock(51000); g.tick();
  assert.strictEqual(g.s.phase, 'finalReveal');
  g.act('next');
  const want = top4 + f().qs[0].answers[0].points;
  if (want >= 200) { assert.strictEqual(g.s.phase, 'finalDone'); assert.strictEqual(f().win, true); }
  else {
    while (g.s.phase === 'finalReveal') g.act('next');
    assert.strictEqual(f().win, false);
    g.act('finalFix', { player: 1, qi: 1, idx: 0 });
  }
});

test('the game moves itself along: title, leftovers, and waits for people between rounds', () => {
  const g = mk();
  g.act('next');
  assert.strictEqual(g.s.phase, 'roundIntro');
  assert.strictEqual(g.view(false).auto, true);
  assert.strictEqual(g.tick(), false);
  g.clock(5000); assert.strictEqual(g.tick(), true);
  assert.strictEqual(g.s.phase, 'faceoff', 'question shows by itself');
  assert.strictEqual(g.view(false).auto, false);
  g.clock(60000); assert.strictEqual(g.tick(), false, 'waits for a buzz for as long as it takes');
  g.act('buzz', { team: 0 });
  g.act('answer', { team: 0, text: board(g)[0].text });
  g.act('decide', { team: 0, choice: 'play' });
  for (const w of ['xxxx', 'yyyy', 'zzzz']) g.act('answer', { team: 0, text: w });
  g.act('answer', { team: 1, text: 'wwww' });
  assert.strictEqual(g.s.phase, 'roundEnd');
  let steps = 0;
  while (g.view(false).auto && steps++ < 20) { g.clock(5000); g.tick(); }
  assert.ok(board(g).every((a) => a.revealed), 'leftovers turn over by themselves');
  assert.strictEqual(steps, board(g).length - 1);
  assert.strictEqual(g.s.phase, 'roundEnd');
  g.clock(600000); assert.strictEqual(g.tick(), false, 'next round waits for a button');
  assert.strictEqual(g.view(false).nextLabel, 'Next round');

  const h = mk();
  h.act('settings', { auto: false });
  h.act('next');
  h.clock(60000);
  assert.strictEqual(h.tick(), false, 'auto-run can be switched off');
});
