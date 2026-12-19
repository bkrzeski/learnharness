'use strict';
// Stacking: material split into short lines, restated in own words, recalled cumulatively (1, 1–2, 1–3…).
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const fail = message => { throw new Error(message); };
const text = (value, label, max = 20000) => {
  if (typeof value !== 'string' || !value.trim()) fail(`${label}: pole nie może być puste.`);
  if (value.length > max) fail(`${label}: tekst jest za długi (maks. ${max} znaków).`);
  return value.trim();
};
function atomicWrite(file, data) {
  const tmp = `${file}.${randomUUID()}.tmp`;
  fs.writeFileSync(tmp, data, { mode: 0o600 }); fs.renameSync(tmp, file);
}
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw new Error(`Nie udało się odczytać ${path.basename(file)}: ${error.message}`); }
}
// The model's reply should be JSON; tolerate a code fence or a sentence around it.
function parseJson(reply) {
  const match = reply.match(/[[{][\s\S]*[\]}]/);
  return JSON.parse(match ? match[0] : reply);
}
function cardsFor(set) {
  return set.lines.map((line, i) => ({
    name: `${set.title} – linijka ${i + 1}`,
    question: `**${set.title}** (${i + 1}/${set.lines.length}). Co następuje po: ${i ? `„${set.lines[i - 1].text}”` : 'początku materiału'}?`,
    answer: `${line.text}${line.own ? `\n\n_Twoimi słowami:_ ${line.own}` : ''}`,
  }));
}

function activate(ctx) {
  fs.mkdirSync(ctx.dataDirectory, { recursive: true });
  const file = path.join(ctx.dataDirectory, 'stacking.json');
  const outboxFile = path.join(ctx.dataDirectory, 'outbox.json');
  let state = readJson(file, { version: 1, sets: [] });
  const change = update => { const next = structuredClone(state); const result = update(next); atomicWrite(file, JSON.stringify(next)); state = next; return result; };
  const find = (s, id) => s.sets.find(set => set.id === id) ?? fail('Nie ma takiego stackingu.');
  const view = () => ({ sets: state.sets, outbox: readJson(outboxFile, []).length });

  async function ask(system, user) {
    const catalog = await ctx.inference.catalog();
    const pin = catalog.slots?.cheap;
    if (!pin?.model) fail('Ustaw tani model (slot „cheap”) w Ustawieniach → Modele.');
    const message = await ctx.inference.complete({ model: { ...pin.model, ...(pin.thinkingLevel ? { thinkingLevel: pin.thinkingLevel } : {}) }, purpose: 'user', context: { systemPrompt: system, messages: [{ role: 'user', content: user, timestamp: Date.now() }] } });
    if (message.stopReason === 'error' || message.stopReason === 'aborted') fail(message.errorMessage || 'Model nie odpowiedział.');
    return (message.content || []).filter(part => part.type === 'text').map(part => part.text).join('');
  }

  ctx.handle('get-state', () => view());
  ctx.handle('create', async ({ title, material }) => {
    title = text(title, 'Tytuł', 200); material = text(material, 'Materiał');
    const reply = await ask(
      'Dzielisz materiał do nauki na krótkie linijki do techniki stacking (odtwarzanie kolejno 1, 1–2, 1–3…). Każda linijka to jedna myśl, najwyżej ok. 15 słów, w kolejności z materiału. Zachowaj język materiału i angielskie terminy. Nie dodawaj nic od siebie. Zwykle 5–15 linijek. Odpowiedz WYŁĄCZNIE tablicą JSON napisów, np. ["…","…"].',
      material);
    let lines;
    try { lines = parseJson(reply); } catch { fail('Model zwrócił coś, czego nie da się podzielić na linijki. Spróbuj jeszcze raz.'); }
    if (!Array.isArray(lines)) fail('Model nie zwrócił listy linijek.');
    lines = lines.filter(line => typeof line === 'string' && line.trim()).map(line => ({ text: line.trim().slice(0, 500), own: '' }));
    if (!lines.length) fail('Nie wyszła żadna linijka.');
    const id = randomUUID();
    change(s => { s.sets.unshift({ id, title, material, lines: lines.slice(0, 40), reached: 0, createdAt: Date.now(), attempts: [] }); });
    return { ...view(), id };
  });
  ctx.handle('save-own', ({ id, index, own }) => {
    change(s => { const set = find(s, id); const line = set.lines[index] ?? fail('Nie ma takiej linijki.'); line.own = typeof own === 'string' ? own.slice(0, 1000) : ''; });
    return view();
  });
  ctx.handle('check-recall', async ({ id, upto, recall }) => {
    const set = find(state, id);
    if (!Number.isInteger(upto) || upto < 1 || upto > set.lines.length) fail('Nieprawidłowy zakres linijek.');
    recall = text(recall, 'Odtworzenie', 10000);
    const expected = set.lines.slice(0, upto).map((line, i) => `${i + 1}. ${line.text}${line.own ? ` (uczeń ujął to tak: ${line.own})` : ''}`).join('\n');
    const reply = await ask(
      'Sprawdzasz odtworzenie z pamięci w technice stacking. Uczeń miał odtworzyć linijki po kolei, własnymi słowami. Liczy się sens, nie dosłowne brzmienie. Bądź surowy wobec pominięć i błędów merytorycznych, łagodny wobec słów. Odpowiedz WYŁĄCZNIE JSON-em: {"missing":[numery pominiętych linijek],"wrong":[numery linijek z błędem],"feedback":"1–3 zdania po polsku, zwracaj się do ucznia na „ty”: co pominąłeś lub pomyliłeś"}.',
      `Linijki do odtworzenia:\n${expected}\n\nOdtworzenie ucznia:\n${recall}`);
    let verdict;
    try { verdict = parseJson(reply); } catch { verdict = { missing: [], wrong: [], feedback: reply.trim() || 'Brak oceny.', unparsed: true }; }
    const nums = list => Array.isArray(list) ? [...new Set(list.filter(n => Number.isInteger(n) && n >= 1 && n <= upto))].sort((a, b) => a - b) : [];
    const result = { missing: nums(verdict.missing), wrong: nums(verdict.wrong), feedback: String(verdict.feedback || '').slice(0, 1500) };
    result.ok = !verdict.unparsed && !result.missing.length && !result.wrong.length;
    change(s => { const target = find(s, id); target.attempts.push({ at: Date.now(), upto, ok: result.ok, missing: result.missing, wrong: result.wrong }); if (result.ok) target.reached = Math.max(target.reached, upto); });
    return { ...view(), result };
  });
  ctx.handle('restart', ({ id }) => { change(s => { find(s, id).reached = 0; }); return view(); });
  ctx.handle('delete', ({ id }) => { change(s => { find(s, id); s.sets = s.sets.filter(set => set.id !== id); }); return view(); });
  // Hand-off to the Flashcards plugin: it imports and empties this outbox.
  ctx.handle('send-to-flashcards', ({ id }) => {
    const set = find(state, id);
    const outbox = readJson(outboxFile, []).filter(entry => entry.stackingId !== id);
    outbox.push({ id: randomUUID(), stackingId: id, deckName: `Stacking: ${set.title}`, cards: cardsFor(set) });
    atomicWrite(outboxFile, JSON.stringify(outbox));
    change(s => { find(s, id).sentAt = Date.now(); });
    return view();
  });
}

module.exports = { activate, cardsFor, parseJson };
