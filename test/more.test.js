'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { DrawGame } = require('../draw');
const { DashGame } = require('../dash');
const words = require('../draw-words.json');

function clocked(make) {
  let t = 9000000;
  const g = make(() => t);
  g.clock = (ms) => { t += ms; };
  return g;
}

test('Scribble Rush: turns, points, skips, and the word stays off the telly', () => {
  const g = clocked((now) => new DrawGame(words, { now, random: () => 0, teamNames: ['A', 'B'] }));
  g.act('next');
  assert.strictEqual(g.s.phase, 'ready');
  const artist = g.s.team;
  g.act('go', { team: 1 - artist });
  assert.strictEqual(g.s.phase, 'ready', 'only the family whose turn it is can start');
  g.act('go', { team: artist });
  assert.strictEqual(g.s.phase, 'drawing');
  assert.strictEqual(g.view(false, { role: 'tv' }).word, null);
  const w = g.view(false, { role: 'team', team: artist }).word;
  assert.ok(w && words.words.includes(w));
  assert.strictEqual(g.addInk(1 - artist, [[1, 1, 1]]), null, 'the other family cannot draw');
  assert.deepStrictEqual(g.addInk(artist, [[10, 20, 1], [30, 40], [5000, 1], 'x']), [[10, 20, 1], [30, 40]]);
  assert.strictEqual(g.ink.length, 1);
  const ink = g.s.inkId;
  g.clock(2000);
  g.act('got', { team: artist });
  g.act('got', { team: artist });
  assert.strictEqual(g.s.teams[artist].score, 1, 'a double tap scores once');
  assert.strictEqual(g.s.teams[artist].score, 1);
  assert.strictEqual(g.ink.length, 0, 'a new word starts with a clean sheet');
  assert.ok(g.s.inkId > ink);
  assert.notStrictEqual(g.view(false, { role: 'team' }).word, w);
  for (let i = 0; i < 5; i++) { g.clock(1000); g.act('skip', { team: artist }); }
  assert.strictEqual(g.s.skips, 3, 'three skips a turn');
  g.clock(61000);
  assert.ok(g.tick());
  let v = g.view(false, { role: 'tv' });
  assert.strictEqual(v.phase, 'turnEnd');
  assert.ok(v.missed, 'the word they ran out of time on is shown');
  assert.strictEqual(v.nextLabel, 'Next turn');
  for (let turn = 1; turn < 6; turn++) {
    g.act('next');
    assert.strictEqual(g.s.team, turn % 2 ? 1 - artist : artist, 'families alternate');
    g.act('go', { team: g.s.team });
    g.clock(61000); g.tick();
  }
  assert.strictEqual(g.view().nextLabel, 'Final scores');
  g.act('next');
  v = g.view();
  assert.strictEqual(v.phase, 'gameOver');
  assert.strictEqual(v.winner, artist);
});

test('Countdown Clash: tapping race, stop the clock, and wait for green', () => {
  const g = clocked((now) => new DashGame({ now, random: () => 0, teamNames: ['A', 'B'] }));
  const run = (ms) => { g.clock(ms); while (g.tick()) { /* settle */ } };
  g.act('next', { at: 0 }); g.act('next', { at: 0 });
  assert.strictEqual(g.s.phase, 'intro', 'a double tap does not skip the title');
  run(7100); assert.strictEqual(g.s.phase, 'countdown');
  g.act('tap', { team: 0, n: 5 });
  run(3700); assert.strictEqual(g.s.phase, 'live');
  g.act('tap', { team: 0, n: 5 }); g.act('tap', { team: 1, n: 3 }); g.act('tap', { team: 1, n: 999 });
  assert.deepStrictEqual(g.view().live.taps, [5, 33], 'taps before the start do not count; a batch is capped');
  run(10100);
  assert.strictEqual(g.view().result.winner, 1);
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [0, 10]);
  for (let i = 0; i < 2; i++) { g.act('next'); run(3700); g.act('tap', { team: 0, n: 1 }); run(10100); }
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [20, 10]);
  assert.strictEqual(g.view().nextLabel, 'Next event');

  g.act('next'); assert.strictEqual(g.view().meta.key, 'stop');
  run(7100); run(3700);
  assert.strictEqual(g.view().live.target, 10);
  run(9800); g.act('tap', { team: 0 }); g.act('tap', { team: 0 });
  run(900); g.act('tap', { team: 1 });
  let r = g.view().result;
  assert.deepStrictEqual(r.times, [9.8, 10.7]);
  assert.strictEqual(r.winner, 0);
  g.act('next'); run(3700); run(30000);
  assert.strictEqual(g.view().result.winner, null, 'nobody stopped it: no points');
  g.act('next'); run(3700); run(12900); g.act('tap', { team: 1 }); run(30000);
  assert.strictEqual(g.view().result.winner, 1, 'the only family to stop it wins');
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [30, 20]);

  g.act('next'); assert.strictEqual(g.view().meta.key, 'react');
  run(7100); run(3700);
  assert.strictEqual(JSON.stringify(g.view()).includes('goAt'), false, 'the green moment is never sent out');
  g.act('tap', { team: 0 });
  r = g.view().result;
  assert.strictEqual(r.winner, 1, 'jumping the gun gives it to the other family');
  assert.strictEqual(r.early, 0);
  g.act('next'); run(3700); run(2600);
  assert.strictEqual(g.view().live.green, true);
  g.clock(240); g.act('tap', { team: 0 });
  r = g.view().result;
  assert.strictEqual(r.winner, 0);
  assert.ok(r.ms >= 240 && r.ms < 400);
  for (let i = 0; i < 3; i++) { g.act('next'); run(3700); run(2600); run(5100); assert.strictEqual(g.view().result.winner, null); }
  assert.strictEqual(g.view().nextLabel, 'Final scores');
  g.act('next');
  const v = g.view();
  assert.strictEqual(v.phase, 'gameOver');
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [40, 30]);
  assert.strictEqual(v.winner, 0);
});

test('Closest Call: secret guesses, higher or lower, closest scores', () => {
  const { GuessGame, PER_GAME } = require('../guess');
  const bank = require('../guess-questions.json');
  const g = clocked((now) => new GuessGame(bank, { now, random: () => 0, teamNames: ['A', 'B'] }));
  const run = (ms) => { g.clock(ms); while (g.tick()) { /* settle */ } };
  const tv = () => g.view(false, { role: 'tv', team: null });
  const dev = (team) => g.view(false, { role: 'team', team });
  const answer = () => bank[g.s.order[g.s.qi]].a;
  g.act('next', { at: 0 }); g.act('next', { at: 0 });
  assert.strictEqual(g.s.phase, 'question', 'a double tap on Start does not skip anything');
  assert.strictEqual(g.s.order.length, PER_GAME);
  assert.strictEqual(JSON.stringify(tv()).includes('"answer"'), false, 'the answer is not sent out while guessing');

  // only your own device sees your number before the reveal
  g.act('guess', { team: 0, n: '1,200' });
  assert.strictEqual(g.s.phase, 'question');
  assert.strictEqual(dev(0).mine, 1200);
  assert.strictEqual(dev(1).mine, null);
  assert.strictEqual(tv().mine, undefined);
  assert.strictEqual(tv().guesses, undefined);
  assert.deepStrictEqual(tv().locked, [true, false]);
  g.act('change', { team: 0 });
  assert.deepStrictEqual(tv().locked, [false, false]);
  g.act('guess', { team: 1, n: 'abc' });
  assert.deepStrictEqual(tv().locked, [false, false], 'a guess with no digits is ignored');

  // both too low: "higher", then the answer, closest scores 10
  let a = answer();
  g.act('guess', { team: 0, n: a - 5 > 0 ? a - 5 : 0 });
  g.act('guess', { team: 1, n: a - 2 > 0 ? a - 2 : 0 });
  assert.strictEqual(g.s.phase, 'reveal');
  assert.strictEqual(tv().stage, 0);
  assert.strictEqual(tv().hint, undefined);
  assert.strictEqual(tv().nextLabel, null);
  g.act('next'); assert.strictEqual(g.s.phase, 'reveal', 'Next does nothing until the answer is up');
  run(2700);
  assert.strictEqual(tv().hint, 'higher');
  assert.strictEqual(tv().answer, undefined);
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [0, 0], 'no points until the answer is shown');
  run(3100);
  assert.strictEqual(tv().answer, a);
  assert.strictEqual(tv().result.winner, 1);
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [0, 10]);

  // spot on: 20 points
  g.act('next'); a = answer();
  g.act('guess', { team: 0, n: a }); g.act('guess', { team: 1, n: a + 50 });
  run(2700); assert.strictEqual(tv().hint, 'exact');
  run(3100);
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [20, 10]);

  // one above, one below, same distance: in between, a dead heat, 10 each
  g.act('next'); a = answer();
  g.act('guess', { team: 0, n: a + 3 }); g.act('guess', { team: 1, n: a - 3 });
  run(2700); assert.strictEqual(tv().hint, 'between');
  run(3100);
  assert.strictEqual(tv().result.winner, 'tie');
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [30, 20]);

  // time runs out with one guess in: that family takes it
  g.act('next'); a = answer();
  g.act('guess', { team: 1, n: a + 1000 });
  run(60100); assert.strictEqual(g.s.phase, 'reveal');
  run(2700); assert.strictEqual(tv().hint, 'lower');
  run(3100);
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [30, 30]);

  // nobody guesses: straight to the answer, no points
  g.act('next'); run(60100);
  assert.strictEqual(tv().stage, 2);
  assert.strictEqual(tv().result.winner, null);
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [30, 30]);

  for (let i = 5; i < PER_GAME; i++) {
    g.act('next'); a = answer();
    g.act('guess', { team: 0, n: a + 1 }); g.act('guess', { team: 1, n: a + 9 });
    run(2700); run(3100);
  }
  assert.strictEqual(tv().nextLabel, 'Final scores');
  g.act('next');
  assert.strictEqual(tv().phase, 'gameOver');
  assert.strictEqual(tv().winner, 0);
  const first = g.s.order.slice();
  g.act('next');
  assert.strictEqual(g.s.order.some((i) => first.includes(i)), false, 'the next game has fresh questions');
});
