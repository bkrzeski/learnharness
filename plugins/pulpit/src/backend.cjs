'use strict';
// Pulpit: read-only views over the learner's sessions, graph and Fiszki data,
// plus two small model jobs (filing topics into cabinets, building the glossary).
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const DAY = 86400000;
// FSRS-6 forgetting curve, same constants as the Fiszki scheduler.
const DECAY = -0.1542;
const FACTOR = Math.exp(Math.log(0.9) / DECAY) - 1;
const STOPS = [0, 30, 50, 80, 100];
const fail = message => { throw new Error(message); };

function retrievability(schedule, now) {
  if (!schedule || schedule.state === 0 || schedule.last_review == null || !(schedule.stability > 0)) return null;
  return Math.pow(1 + FACTOR * Math.max(0, (now - schedule.last_review) / DAY) / schedule.stability, DECAY);
}
const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function parseJson(reply) { const m = reply.match(/[[{][\s\S]*[\]}]/); return JSON.parse(m ? m[0] : reply); }
function cleanPath(value) {
  if (typeof value !== 'string') return null;
  const parts = value.split('/').map(p => p.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 4).map(p => p.slice(0, 60));
  return parts.length ? parts.join('/') : null;
}

/** Every graded answer record found anywhere in a session's messages. */
function answersIn(record) {
  const out = [], seen = new Set();
  const visit = (value, depth) => {
    if (!value || typeof value !== 'object' || depth > 8) return;
    if (Array.isArray(value)) { for (const v of value) visit(v, depth + 1); return; }
    if (typeof value.answeredAt === 'string' && typeof value.kind === 'string' && !value.dismissed) {
      const key = `${value.answeredAt}|${value.questionText ?? ''}`;
      if (!seen.has(key)) { seen.add(key); out.push({ at: Date.parse(value.answeredAt), correct: value.dontKnow ? false : value.correct, confidence: value.dontKnow ? 0 : value.confidence }); }
      return;
    }
    for (const v of Object.values(value)) visit(v, depth + 1);
  };
  for (const m of record?.messages ?? []) visit(m, 0);
  return out;
}

function compute({ sessions, records, graph, flashcards, filing, glossary, now = Date.now() }) {
  // Activity: message timestamps and Fiszki reviews; gaps over 5 min are not counted as study time.
  const stamps = [];
  for (const record of records) for (const m of record.messages ?? []) if (Number.isFinite(m.timestamp)) stamps.push(m.timestamp);
  for (const r of flashcards?.reviews ?? []) if (Number.isFinite(r.at)) stamps.push(r.at);
  stamps.sort((a, b) => a - b);
  const minutes = {};
  for (let i = 0; i < stamps.length; i++) {
    const key = dayKey(stamps[i]);
    minutes[key] ??= 0;
    if (i && stamps[i] - stamps[i - 1] < 5 * 60000 && dayKey(stamps[i - 1]) === key) minutes[key] += (stamps[i] - stamps[i - 1]) / 60000;
    else minutes[key] += 1;
  }
  for (const k of Object.keys(minutes)) minutes[k] = Math.round(minutes[k]);
  let streak = 0;
  for (let t = minutes[dayKey(now)] ? now : now - DAY; minutes[dayKey(t)]; t -= DAY) streak++;
  let best = 0, run = 0, prev = null;
  for (const key of Object.keys(minutes).sort()) {
    const ms = Date.parse(`${key}T12:00:00`);
    run = prev !== null && Math.round((ms - prev) / DAY) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = ms;
  }
  const weekMinutes = Object.entries(minutes).filter(([k]) => Date.parse(`${k}T12:00:00`) > now - 7 * DAY).reduce((s, [, v]) => s + v, 0);

  // Calibration: stated confidence vs share of correct answers.
  const answersBySession = new Map(records.map(r => [r.id, answersIn(r)]));
  const buckets = STOPS.map(stop => ({ stop, n: 0, correct: 0 }));
  for (const list of answersBySession.values()) for (const a of list) {
    if (typeof a.correct !== 'boolean' || !Number.isFinite(a.confidence)) continue;
    const b = buckets.reduce((best, x) => Math.abs(x.stop - a.confidence) < Math.abs(best.stop - a.confidence) ? x : best);
    b.n++; if (a.correct) b.correct++;
  }

  // Fiszki: retrievability now and the average forgetting curve for the next 30 days.
  const props = Object.values(flashcards?.propositions ?? {}).filter(p => p.cues?.some(c => !c.deleted && !c.pending));
  const reviewed = props.filter(p => retrievability(p.schedule, now) !== null);
  const curve = [];
  for (let d = 0; d <= 30; d += 1) {
    const rs = reviewed.map(p => retrievability(p.schedule, now + d * DAY));
    curve.push({ day: d, r: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null });
  }
  const rByProp = new Map(reviewed.map(p => [p.id, retrievability(p.schedule, now)]));

  // Cabinet: topics = teaching sessions; concepts = graph propositions first seen there.
  const nodeSessions = graph?.nodeSessions ?? {};
  const conceptsBySession = new Map();
  for (const node of graph?.propositions ?? []) for (const sid of nodeSessions[node.id] ?? []) {
    if (!conceptsBySession.has(sid)) conceptsBySession.set(sid, []);
    conceptsBySession.get(sid).push({ id: node.id, name: node.name, r: rByProp.get(node.id) ?? null });
  }
  const topics = sessions.map(s => {
    const concepts = conceptsBySession.get(s.id) ?? [];
    const answers = (answersBySession.get(s.id) ?? []).filter(a => typeof a.correct === 'boolean').slice(-10);
    const signals = [];
    if (answers.length) signals.push(answers.filter(a => a.correct).length / answers.length);
    const rs = concepts.map(c => c.r).filter(r => r !== null);
    if (rs.length) signals.push(rs.reduce((a, b) => a + b, 0) / rs.length);
    return { id: s.id, title: s.title, kind: s.kind, updatedAt: s.updatedAt, path: filing[s.id] ?? null, concepts, answers: answers.length, mastery: signals.length ? signals.reduce((a, b) => a + b, 0) / signals.length : null };
  });
  return {
    topics,
    unfiled: topics.filter(t => !t.path).length,
    stats: { minutes, streak, best, weekMinutes, totalMinutes: Object.values(minutes).reduce((a, b) => a + b, 0), today: minutes[dayKey(now)] ?? 0 },
    calibration: buckets,
    forgetting: { cards: reviewed.length, curve, dueToday: reviewed.filter(p => p.schedule.due <= now + DAY).length },
    glossary,
  };
}

function activate(ctx) {
  fs.mkdirSync(ctx.dataDirectory, { recursive: true });
  const file = path.join(ctx.dataDirectory, 'pulpit.json');
  let state;
  try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { state = { version: 1, filing: {}, glossary: [], glossarySessions: {} }; }
  const save = () => { const tmp = `${file}.${randomUUID()}.tmp`; fs.writeFileSync(tmp, JSON.stringify(state)); fs.renameSync(tmp, file); };
  const flashcardsFile = path.join(path.dirname(ctx.dataDirectory), 'flashcards', 'flashcards.json');
  const readFlashcards = () => { try { return JSON.parse(fs.readFileSync(flashcardsFile, 'utf8')); } catch { return null; } };
  const sessions = () => ctx.learning.listSessions().filter(s => s.messageCount > 0);
  function snapshot() {
    const list = sessions();
    return compute({ sessions: list, records: list.map(s => ctx.learning.getSession(s.id)).filter(Boolean), graph: ctx.learning.graph(), flashcards: readFlashcards(), filing: state.filing, glossary: state.glossary });
  }
  async function ask(system, user) {
    const catalog = await ctx.inference.catalog();
    const pin = catalog.slots?.cheap;
    if (!pin?.model) fail('Ustaw tani model (slot „cheap”) w Ustawieniach → Modele.');
    const message = await ctx.inference.complete({ model: { ...pin.model, ...(pin.thinkingLevel ? { thinkingLevel: pin.thinkingLevel } : {}) }, purpose: 'user', context: { systemPrompt: system, messages: [{ role: 'user', content: user, timestamp: Date.now() }] } });
    if (message.stopReason === 'error' || message.stopReason === 'aborted') fail(message.errorMessage || 'Model nie odpowiedział.');
    return (message.content || []).filter(p => p.type === 'text').map(p => p.text).join('');
  }

  const ORGANIZE_SYSTEM = [
    'Układasz tematy lekcji w szafie z szufladami. Ścieżka to „Szafka/Szuflada” albo „Szafka/Szuflada/Podszuflada”, po polsku, krótkie nazwy.',
    'Szafka = szeroka dziedzina (np. Statystyka i analiza danych, Uczenie maszynowe, Historia Polski, Historia starożytna, Programowanie).',
    'Szuflada = KONKRETNY dział tej dziedziny, którego dotyczy temat (np. Prawdopodobieństwo warunkowe, Testy statystyczne, Drzewa decyzyjne, Piastowie).',
    'Szuflada nigdy nie powtarza nazwy szafki ani nie jest ogólną dyscypliną (źle: „Matematyka/Statystyka”, „Nauka/Inne”).',
    'Tematy z tej samej dziedziny trafiają do tej samej szafki. Używaj istniejących ścieżek, gdy naprawdę pasują.',
    'Odpowiedz WYŁĄCZNIE JSON-em {"<id>": "<ścieżka>"}.',
  ].join('\n');
  async function fileTopics(todo, existing) {
    if (!todo.length) return;
    const reply = await ask(ORGANIZE_SYSTEM,
      `Istniejące ścieżki:\n${existing.join('\n') || '(brak)'}\n\nTematy:\n${todo.map(t => `${t.id}: ${t.title}${t.concepts.length ? ` — pojęcia: ${t.concepts.slice(0, 10).map(c => c.name).join('; ')}` : ''}`).join('\n')}`);
    let parsed;
    try { parsed = parseJson(reply); } catch { fail('Model nie zwrócił poprawnego podziału. Spróbuj jeszcze raz.'); }
    state.filedTitles ??= {};
    for (const t of todo) { const p = cleanPath(parsed?.[t.id]); if (p) { state.filing[t.id] = p; state.filedTitles[t.id] = t.title; } }
    save();
  }
  // A topic whose title changed since it was filed (e.g. a new automatic
  // title) is filed again, unless the learner moved it by hand.
  function staleIds(topics) {
    const titles = state.filedTitles ?? {};
    return new Set(topics.filter(t => t.path && titles[t.id] !== undefined && titles[t.id] !== t.title).map(t => t.id));
  }
  const withStale = data => ({ ...data, unfiled: data.unfiled + staleIds(data.topics).size });
  ctx.handle('organize', async () => {
    const data = snapshot();
    const stale = staleIds(data.topics);
    const todo = data.topics.filter(t => !t.path || stale.has(t.id)).slice(0, 30);
    await fileTopics(todo, [...new Set(Object.entries(state.filing).filter(([id]) => !stale.has(id)).map(([, p]) => p))].sort());
    return withStale(snapshot());
  });
  ctx.handle('overview', () => withStale(snapshot()));
  ctx.handle('reorganize', async () => {
    const data = snapshot();
    const manual = new Set(state.manual ?? []);
    const todo = data.topics.filter(t => !manual.has(t.id)).slice(0, 40);
    for (const t of todo) delete state.filing[t.id];
    await fileTopics(todo, [...new Set(Object.entries(state.filing).map(([, p]) => p))].sort());
    return withStale(snapshot());
  });
  ctx.handle('move', ({ sessionId, path: target }) => {
    if (typeof sessionId !== 'string') fail('Brak tematu.');
    const p = cleanPath(target);
    if (p) state.filing[sessionId] = p; else delete state.filing[sessionId];
    state.manual = [...new Set([...(state.manual ?? []).filter(id => id !== sessionId), ...(p ? [sessionId] : [])])];
    if (state.filedTitles) delete state.filedTitles[sessionId];
    save(); return snapshot();
  });
  ctx.handle('glossary-build', async () => {
    const graph = ctx.learning.graph();
    const list = sessions().filter(s => (graph.propositions ?? []).some(n => (graph.nodeSessions?.[n.id] ?? []).includes(s.id)));
    const todo = list.filter(s => state.glossarySessions[s.id] !== s.updatedAt).slice(0, 5);
    if (!todo.length) return snapshot();
    for (const s of todo) {
      const statements = (graph.propositions ?? []).filter(n => (graph.nodeSessions?.[n.id] ?? []).includes(s.id)).slice(0, 60).map(n => `- ${n.name}: ${n.statement}`).join('\n');
      const reply = await ask(
        'Z notatek wyciągasz słowniczek najważniejszych pojęć (5–20). Dla każdego: termin po polsku, termin angielski (pusty, gdy nie ma sensu), definicja w jednym prostym zdaniu po polsku. Odpowiedz WYŁĄCZNIE tablicą JSON [{"pl":"…","en":"…","def":"…"}].',
        `Temat: ${s.title}\n${statements}`);
      let terms = [];
      try { terms = parseJson(reply); } catch { continue; }
      if (!Array.isArray(terms)) continue;
      state.glossary = state.glossary.filter(g => g.sessionId !== s.id);
      for (const t of terms) if (t && typeof t.pl === 'string' && t.pl.trim()) state.glossary.push({ pl: t.pl.trim().slice(0, 120), en: String(t.en ?? '').trim().slice(0, 120), def: String(t.def ?? '').trim().slice(0, 400), sessionId: s.id, topic: s.title });
      state.glossarySessions[s.id] = s.updatedAt;
      save();
    }
    return snapshot();
  });
}

module.exports = { activate, compute, answersIn, retrievability, cleanPath };
