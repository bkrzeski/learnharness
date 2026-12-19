'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compute, answersIn, cleanPath } = require('../src/backend.cjs');
const DAY = 86400000;

test('answersIn finds graded answers once, nested anywhere in messages', () => {
  const answer = { kind: 'quiz', questionText: 'Q', answeredAt: '2026-12-18T10:00:00Z', correct: true, confidence: 80 };
  const record = { messages: [{ role: 'toolResult', details: answer }, { role: 'toolResult', content: [{ details: answer }] }, { details: { ...answer, dismissed: true, answeredAt: 'x' } }] };
  assert.equal(answersIn(record).length, 1);
});

test('cleanPath trims and caps depth', () => {
  assert.equal(cleanPath(' Historia / Polska //Piastowie/a/b '), 'Historia/Polska/Piastowie/a');
  assert.equal(cleanPath('  '), null);
});

test('compute: streak, calibration buckets, mastery and forgetting curve', () => {
  const now = Date.parse('2026-12-19T15:00:00');
  const at = (days, minutes = 0) => now - days * DAY + minutes * 60000;
  const records = [{ id: 's1', messages: [
    { timestamp: at(0) }, { timestamp: at(0, 3) }, { timestamp: at(1) }, { timestamp: at(2) },
    { role: 'toolResult', details: { kind: 'quiz', answeredAt: new Date(at(0)).toISOString(), questionText: 'a', correct: true, confidence: 80 } },
    { role: 'toolResult', details: { kind: 'quiz', answeredAt: new Date(at(0, 1)).toISOString(), questionText: 'b', correct: false, confidence: 75 } },
  ] }];
  const flashcards = { reviews: [], propositions: { n1: { id: 'n1', cues: [{}], schedule: { state: 2, stability: 10, last_review: at(2), due: at(-8) } } } };
  const graph = { propositions: [{ id: 'n1', name: 'Podział węzła' }], nodeSessions: { n1: ['s1'] } };
  const out = compute({ sessions: [{ id: 's1', title: 'Drzewa', kind: 'teach' }], records, graph, flashcards, filing: { s1: 'Informatyka/ML' }, glossary: [], now });
  assert.equal(out.stats.streak, 3);
  assert.equal(out.stats.today, 4);
  const b80 = out.calibration.find(b => b.stop === 80);
  assert.deepEqual([b80.n, b80.correct], [2, 1]);
  assert.equal(out.topics[0].path, 'Informatyka/ML');
  assert.ok(out.topics[0].mastery > 0.5 && out.topics[0].mastery < 1);
  assert.equal(out.forgetting.cards, 1);
  assert.ok(out.forgetting.curve[30].r < out.forgetting.curve[0].r);
  assert.equal(out.unfiled, 0);
});
