'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { activate, parseJson } = require('../src/backend.cjs');

function harness(t, replies) {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'stacking-'));
  t.after(() => fs.rmSync(dataDirectory, { recursive: true, force: true }));
  const handlers = {}, prompts = [];
  activate({
    dataDirectory,
    handle: (name, fn) => { handlers[name] = fn; },
    inference: {
      catalog: async () => ({ slots: { cheap: { model: { provider: 'test', id: 'cheap' } } }, models: [] }),
      complete: async request => { prompts.push(request); return { stopReason: 'stop', content: [{ type: 'text', text: replies.shift() }] }; },
    },
  });
  return { call: (name, input = {}) => handlers[name](input), dataDirectory, prompts };
}

test('parseJson tolerates code fences', () => {
  assert.deepEqual(parseJson('```json\n["a","b"]\n```'), ['a', 'b']);
});

test('create, own words, cumulative recall and hand-off to Fiszki', async t => {
  const h = harness(t, ['["Linia A","Linia B"]', '{"missing":[],"wrong":[],"feedback":"OK"}', '{"missing":[1],"wrong":[],"feedback":"Brak A"}', '{"missing":[],"wrong":[],"feedback":"OK"}']);
  const created = await h.call('create', { title: 'Test', material: 'A. B.' });
  assert.equal(created.sets[0].lines.length, 2);
  h.call('save-own', { id: created.id, index: 0, own: 'a' }); h.call('save-own', { id: created.id, index: 1, own: 'b' });
  let r = await h.call('check-recall', { id: created.id, upto: 1, recall: 'a' });
  assert.equal(r.result.ok, true); assert.equal(r.sets[0].reached, 1);
  r = await h.call('check-recall', { id: created.id, upto: 2, recall: 'b' });
  assert.equal(r.result.ok, false); assert.deepEqual(r.result.missing, [1]); assert.equal(r.sets[0].reached, 1);
  r = await h.call('check-recall', { id: created.id, upto: 2, recall: 'a b' });
  assert.equal(r.sets[0].reached, 2);
  const sent = h.call('send-to-flashcards', { id: created.id });
  assert.equal(sent.outbox, 1);
  const outbox = JSON.parse(fs.readFileSync(path.join(h.dataDirectory, 'outbox.json'), 'utf8'));
  assert.equal(outbox[0].deckName, 'Stacking: Test'); assert.equal(outbox[0].cards.length, 2);
  assert.match(outbox[0].cards[1].question, /Linia A/);
  assert.equal(h.call('send-to-flashcards', { id: created.id }).outbox, 1, 'resending replaces, not duplicates');
});

test('rejects empty material without calling the model', async t => {
  const h = harness(t, []);
  await assert.rejects(h.call('create', { title: 'X', material: '  ' }), /nie może być puste/);
  assert.equal(h.prompts.length, 0);
});
