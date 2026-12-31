'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { KnowGame, parseFamilies } = require('../know');
const bank = require('../know-questions.json');

const FAMILIES = parseFamilies('Mum:mum,Dad:dad,Ben:child,Evie:child|Mum:mum,Dad:dad,Max:child');

function mk() {
  let t = 5000000;
  const g = new KnowGame(bank, { now: () => t, random: () => 0, teamNames: ['A', 'B'], families: FAMILIES });
  g.clock = (ms) => { t += ms; };
  // let the game move itself until it needs a person
  g.run = () => { for (let i = 0; i < 50 && g.view().auto; i++) { g.clock(7000); g.tick(); } };
  return g;
}

test('families are read from the setting', () => {
  assert.deepStrictEqual(FAMILIES[0].map((m) => m.name), ['Mum', 'Dad', 'Ben', 'Evie']);
  assert.deepStrictEqual(FAMILIES[1].map((m) => m.role), ['mum', 'dad', 'child']);
});

test('question bank is well formed', () => {
  for (const grp of ['parent', 'child']) {
    assert.ok(bank[grp].mc.length >= 8 && bank[grp].open.length >= 2);
    for (const q of bank[grp].mc) { assert.ok(q.q.includes('{name}'), q.q); assert.strictEqual(q.o.length, 4, q.q); }
    for (const q of bank[grp].open) assert.ok(q.includes('{name}'), q);
  }
});

test('round one: Mum answers, the kids guess, answers stay secret until the reveal', () => {
  const g = mk();
  g.act('next');
  assert.deepStrictEqual(g.s.rounds, ['mum', 'dad', 'child']);
  assert.strictEqual(g.s.phase, 'roundIntro');
  g.run();
  assert.strictEqual(g.s.phase, 'answer', 'first question appears by itself');
  let v = g.view();
  assert.strictEqual(v.q.type, 'mc');
  assert.strictEqual(v.turns[0].subject, 'Mum');
  assert.deepStrictEqual(v.turns[0].guessers, ['Ben', 'Evie']);
  assert.deepStrictEqual(v.turns[1].guessers, ['Max']);

  g.act('guess', { team: 0, value: 1 });
  assert.strictEqual(g.view().turns[0].hasGuess, false, 'no guessing before Mum has answered');
  g.act('said', { team: 0, value: 2 });
  g.act('said', { team: 0, value: 3 });
  assert.strictEqual(g.s.turns[0].said, 2, 'first answer sticks');
  g.act('said', { team: 0, value: 9 });
  g.act('guess', { team: 0, value: 2 });
  g.act('said', { team: 1, value: 0 });
  v = g.view();
  assert.strictEqual(v.phase, 'answer');
  assert.ok(v.turns[0].hasSaid && v.turns[0].hasGuess && v.turns[0].said === null && v.turns[0].guess === null);
  g.act('redo', { team: 0 });
  assert.strictEqual(g.view().turns[0].hasSaid, false);
  g.act('said', { team: 0, value: 2 });
  g.act('guess', { team: 0, value: 2 });
  g.act('guess', { team: 1, value: 3 });
  assert.strictEqual(g.s.phase, 'reveal');
  assert.strictEqual(g.view().turns[0].said, null, 'nothing shown the instant the reveal starts');
  g.run();
  v = g.view();
  assert.ok(v.done);
  assert.strictEqual(v.turns[0].result, true);
  assert.strictEqual(v.turns[1].result, false);
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [10, 0]);
  assert.strictEqual(v.nextLabel, 'Next question');
  assert.strictEqual(v.auto, false, 'waits for a person between questions');
});

function playMc(g, a, b) {
  g.act('said', { team: 0, value: 0 }); g.act('guess', { team: 0, value: a ? 0 : 1 });
  g.act('said', { team: 1, value: 0 }); g.act('guess', { team: 1, value: b ? 0 : 1 });
  g.run();
}

test('typed question: the other family judges, same words match by themselves', () => {
  const g = mk();
  g.act('next'); g.run();
  for (let i = 0; i < 4; i++) { playMc(g, true, true); g.act('next'); }
  assert.strictEqual(g.view().q.type, 'open', 'last question of the round is typed');
  g.act('said', { team: 0, value: 'Pizza' }); g.act('guess', { team: 0, value: 'the pizzas!' });
  g.act('said', { team: 1, value: 'Roast dinner' }); g.act('guess', { team: 1, value: 'sunday roast' });
  g.run();
  let v = g.view();
  assert.strictEqual(v.turns[0].result, true, 'identical answers need no judge');
  assert.strictEqual(v.judging, 0, 'team A judges team B');
  assert.strictEqual(v.turns[1].said, 'Roast dinner');
  assert.strictEqual(v.nextLabel, null);
  g.act('judge', { team: 1, ok: true });
  assert.strictEqual(g.view().turns[1].result, null, 'a family cannot judge itself');
  g.act('judge', { team: 0, ok: true });
  v = g.view();
  assert.strictEqual(v.turns[1].result, true);
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [60, 60]);
  g.act('flip', { team: 1 });
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [60, 40]);
  assert.strictEqual(v.nextLabel, 'Next round');
});

test('a whole game: Mum, Dad, then the kids take turns in the hot seat', () => {
  const g = mk();
  g.act('next'); g.run();
  const subjects = [];
  let guard = 0;
  while (g.s.phase !== 'gameOver' && guard++ < 60) {
    const v = g.view();
    if (v.phase === 'answer') {
      subjects.push(v.turns[0].subject + '/' + v.turns[1].subject);
      if (v.role === 'child') assert.deepStrictEqual(v.turns[0].guessers, ['Mum', 'Dad']);
      const val = v.q.type === 'mc' ? 0 : 'same';
      for (const team of [0, 1]) { g.act('said', { team, value: val }); g.act('guess', { team, value: val }); }
      g.run();
    } else { g.act('next'); g.run(); }
  }
  assert.strictEqual(subjects.length, 15);
  assert.deepStrictEqual(subjects.slice(0, 5), Array(5).fill('Mum/Mum'));
  assert.deepStrictEqual(subjects.slice(5, 10), Array(5).fill('Dad/Dad'));
  assert.deepStrictEqual(subjects.slice(10), ['Ben/Max', 'Evie/Max', 'Ben/Max', 'Evie/Max', 'Ben/Max']);
  const v = g.view();
  assert.strictEqual(v.winner, 'draw');
  assert.deepStrictEqual(g.s.teams.map((t) => t.score), [180, 180]);
  g.act('newGame');
  assert.strictEqual(g.s.phase, 'lobby');
  assert.strictEqual(g.s.teams[0].score, 0);
});

test('a double tap cannot skip a step; a stuck question can be forced on', () => {
  const g = mk();
  g.act('next', { at: 0 });
  assert.strictEqual(g.s.phase, 'roundIntro');
  g.act('next', { at: 0 });
  assert.strictEqual(g.s.phase, 'roundIntro', 'second tap of the same button is ignored');
  g.run();
  assert.strictEqual(g.s.phase, 'answer');
  g.act('next');
  assert.strictEqual(g.s.phase, 'answer', 'next does nothing while people are answering');
  g.act('said', { team: 0, value: 1 }); g.act('guess', { team: 0, value: 1 });
  g.act('force');
  g.run();
  const v = g.view();
  assert.ok(v.done);
  assert.strictEqual(v.turns[0].result, true);
  assert.strictEqual(v.turns[1].result, false, 'no answer is a miss');
  g.act('next');
  assert.strictEqual(g.s.qn, 1);
  assert.deepStrictEqual(g.order(), [1, 0], 'the other family is revealed first next time');
});

test('families can be edited in the lobby only; a missing role skips that round', () => {
  const g = mk();
  g.act('members', { team: 1, members: [{ name: 'Mum', role: 'mum' }, { name: 'Max', role: 'child' }, { name: '', role: 'dad' }] });
  assert.deepStrictEqual(g.s.teams[1].members.map((m) => m.name), ['Mum', 'Max']);
  g.act('next');
  assert.deepStrictEqual(g.s.rounds, ['mum', 'child']);
  g.act('members', { team: 1, members: [{ name: 'X', role: 'mum' }, { name: 'Y', role: 'child' }] });
  assert.strictEqual(g.s.teams[1].members[0].name, 'Mum');
});
