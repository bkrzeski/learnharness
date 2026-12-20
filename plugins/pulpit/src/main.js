// Pulpit: Szafa, Statystyki, Słowniczek, paleta poleceń (Ctrl+Shift+K), tryb skupienia (Ctrl+Shift+U).
const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const svgEl = (tag, attrs = {}) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
const message = e => e instanceof Error ? e.message : String(e);
const pct = v => v === null || v === undefined ? '–' : `${Math.round(v * 100)}%`;
// Mastery colour: red (0) → amber → green (1); grey when nothing is known yet.
const masteryColor = v => v === null || v === undefined ? 'var(--muted-foreground, #999)' : `hsl(${Math.round(Math.max(0, Math.min(1, (v - 0.5) / 0.45)) * 120)} 65% 42%)`;
const avg = list => { const xs = list.filter(x => x !== null && x !== undefined); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; };
const UNFILED = 'Nieposegregowane';
let pendingPath = null;

export function activate(ctx) {
  const regs = [];
  function frame(container, title, intro) {
    const root = el('div', 'pl-root'), error = el('p', 'pl-error'), body = el('div');
    error.setAttribute('role', 'alert');
    root.append(el('h2', 'pl-title', title));
    if (intro) root.append(el('p', 'pl-muted', intro));
    root.append(error, body); container.append(root);
    return { root, error, body };
  }
  function makeButton(parent, label, action, signal, options = {}, onError) {
    const slot = el('span', 'pl-button'); parent.append(slot);
    let busy = false;
    const handle = ctx.ui.mountButton(slot, { label, size: 'sm', variant: 'outline', ...options, onClick: async () => {
      if (busy) return; busy = true; handle.update({ disabled: true });
      try { await action(); } catch (e) { onError?.(message(e)); } finally { busy = false; if (!signal.aborted) handle.update({ disabled: false }); }
    } }, { signal });
    return handle;
  }
  function bar(value) {
    const outer = el('span', 'pl-bar'); const inner = el('span', 'pl-bar-fill');
    inner.style.width = value === null ? '100%' : `${Math.round(value * 100)}%`; inner.style.background = masteryColor(value);
    if (value === null) inner.style.opacity = '0.25';
    outer.append(inner); outer.title = value === null ? 'Brak danych: odpowiedz na pytania albo powtórz fiszki' : `Opanowanie ${pct(value)}`;
    return outer;
  }

  // ── Szafa ────────────────────────────────────────────────────────────────
  function mountCabinet(container, signal) {
    const { error, body } = frame(container, 'Szafa', 'Szafki to dziedziny, szuflady to poddziedziny, a na dnie leżą tematy z Twoich lekcji. Kolor pokazuje opanowanie: zielony = umiesz, czerwony = do powtórki, szary = jeszcze nie sprawdzone.');
    let data = null, at = pendingPath ?? []; pendingPath = null;
    let scope = new AbortController();
    signal.addEventListener('abort', () => scope.abort(), { once: true });
    const showError = text => { error.textContent = text; };
    const load = async (op = 'overview', input = {}) => { data = await ctx.call(op, input); if (!signal.aborted) render(); };
    function tree() {
      const root = { name: '', children: new Map(), topics: [] };
      for (const t of data.topics) {
        const parts = t.path ? t.path.split('/') : [UNFILED];
        let node = root;
        for (const part of parts) { if (!node.children.has(part)) node.children.set(part, { name: part, children: new Map(), topics: [] }); node = node.children.get(part); }
        node.topics.push(t);
      }
      return root;
    }
    const allTopics = node => [...node.topics, ...[...node.children.values()].flatMap(allTopics)];
    function render() {
      scope.abort(); scope = new AbortController(); body.replaceChildren();
      const toolbar = el('div', 'pl-toolbar'); body.append(toolbar);
      if (data.unfiled) makeButton(toolbar, `Uporządkuj nowe tematy (${data.unfiled})`, async () => { showError(''); await load('organize'); }, scope.signal, { variant: 'default' }, showError);
      if (data.topics.length) makeButton(toolbar, 'Ułóż szafę od nowa', async () => { showError(''); await load('reorganize'); }, scope.signal, {}, showError);
      let node = tree();
      for (const part of at) { const next = node.children.get(part); if (!next) { at = []; node = tree(); break; } node = next; }
      // Breadcrumb
      const crumbs = el('div', 'pl-crumbs');
      const crumb = (label, depth) => { const a = el('button', 'pl-crumb', label); a.type = 'button'; a.addEventListener('click', () => { at = at.slice(0, depth); render(); }); crumbs.append(a); };
      crumb('Szafa', 0); at.forEach((part, i) => { crumbs.append(el('span', 'pl-muted', ' › ')); crumb(part, i + 1); });
      body.append(crumbs);
      if (!data.topics.length) { body.append(el('p', 'pl-muted', 'Szafa jest pusta. Zacznij lekcję, a temat trafi tutaj.')); return; }
      if (!at.length) {
        const grid = el('div', 'pl-cabinets');
        for (const child of [...node.children.values()].sort((a, b) => (a.name === UNFILED) - (b.name === UNFILED) || a.name.localeCompare(b.name, 'pl'))) {
          const topics = allTopics(child), m = avg(topics.map(t => t.mastery));
          const box = el('button', 'pl-cabinet'); box.type = 'button';
          const plate = el('span', 'pl-plate', child.name);
          const drawers = el('span', 'pl-cabinet-drawers');
          const names = [...child.children.keys()].slice(0, 4);
          for (let i = 0; i < Math.max(3, names.length); i++) { const d = el('span', 'pl-mini-drawer'); d.append(el('span', 'pl-mini-label', names[i] ?? '')); drawers.append(d); }
          box.append(plate, drawers, el('span', 'pl-muted', `tematy: ${topics.length} · opanowanie ${pct(m)}`), bar(m));
          box.addEventListener('click', () => { at = [child.name]; render(); });
          grid.append(box);
        }
        body.append(grid); return;
      }
      for (const child of [...node.children.values()].sort((a, b) => a.name.localeCompare(b.name, 'pl'))) {
        const topics = allTopics(child), m = avg(topics.map(t => t.mastery));
        const drawer = el('button', 'pl-drawer'); drawer.type = 'button';
        drawer.append(el('span', 'pl-plate', child.name), el('span', 'pl-handle'), el('span', 'pl-muted', `${topics.length} ${topics.length === 1 ? 'temat' : 'tematy'}`), bar(m));
        drawer.addEventListener('click', () => { at = [...at, child.name]; render(); });
        body.append(drawer);
      }
      for (const t of node.topics.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))) body.append(topicCard(t));
    }
    function topicCard(t) {
      const card = el('div', 'pl-card');
      const head = el('div', 'pl-card-head');
      head.append(el('span', 'pl-card-title', t.title || 'Bez tytułu'), bar(t.mastery));
      card.append(head);
      card.append(el('p', 'pl-muted', `${t.kind === 'practice' ? 'Ćwiczenia' : 'Lekcja'} · pojęcia: ${t.concepts.length} · odpowiedzi: ${t.answers} · opanowanie ${pct(t.mastery)}`));
      if (t.concepts.length) {
        const list = el('ul', 'pl-concepts');
        for (const c of t.concepts.slice(0, 40)) { const li = el('li'); const dot = el('span', 'pl-dot'); dot.style.background = masteryColor(c.r); li.append(dot, document.createTextNode(c.name)); list.append(li); }
        card.append(list);
      }
      const actions = el('div', 'pl-toolbar'); card.append(actions);
      makeButton(actions, 'Otwórz lekcję', async () => ctx.app.openSession(t.id), scope.signal, { variant: 'default' });
      makeButton(actions, 'Przełóż…', async () => {
        const input = el('input', 'pl-input'); input.value = t.path ?? ''; input.placeholder = 'np. Historia/Polska';
        const row = el('div', 'pl-toolbar'); row.append(input); actions.after(row); input.focus();
        input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); void load('move', { sessionId: t.id, path: input.value }).catch(x => showError(message(x))); } if (e.key === 'Escape') row.remove(); });
        row.append(el('span', 'pl-muted', 'Enter zapisuje, puste pole = nieposegregowane'));
      }, scope.signal, {}, showError);
      return card;
    }
    body.append(el('p', 'pl-muted', 'Wczytywanie…'));
    load().catch(e => showError(message(e)));
    return () => scope.abort();
  }

  // ── Statystyki ───────────────────────────────────────────────────────────
  function mountStats(container, signal) {
    const { error, body } = frame(container, 'Statystyki', null);
    ctx.call('overview').then(data => { if (!signal.aborted) renderStats(body, data); }).catch(e => { error.textContent = message(e); });
    return () => {};
  }
  function renderStats(body, data) {
    const s = data.stats;
    const tiles = el('div', 'pl-tiles');
    for (const [label, value] of [['Seria dni', s.streak], ['Najdłuższa seria', s.best], ['Dziś (min)', s.today], ['Ostatnie 7 dni (min)', s.weekMinutes], ['Łącznie (h)', (s.totalMinutes / 60).toFixed(1)]]) {
      const t = el('div', 'pl-tile'); t.append(el('span', 'pl-tile-value', String(value)), el('span', 'pl-muted', label)); tiles.append(t);
    }
    body.append(tiles);
    body.append(el('h3', 'pl-subtitle', 'Dni nauki w ostatnim roku'));
    body.append(heatmap(s.minutes));
    body.append(el('h3', 'pl-subtitle', 'Kalibracja: deklarowana pewność a trafność'));
    body.append(el('p', 'pl-muted', 'Punkt pod przekątną: przeceniasz swoją wiedzę. Nad przekątną: wiesz więcej, niż myślisz. Liczby to liczba odpowiedzi.'));
    body.append(calibration(data.calibration));
    body.append(el('h3', 'pl-subtitle', 'Krzywa zapominania (Fiszki, FSRS)'));
    body.append(el('p', 'pl-muted', data.forgetting.cards ? `Średnia szansa przypomnienia ${data.forgetting.cards} powtarzanych kart, jeśli nic nie zrobisz przez kolejne dni. Linia przerywana to cel 90%.` : 'Brak powtarzanych fiszek. Krzywa pojawi się po pierwszych powtórkach.'));
    if (data.forgetting.cards) body.append(forgetting(data.forgetting.curve));
  }
  function heatmap(minutes) {
    const cell = 12, gap = 2, weeks = 53;
    const svg = svgEl('svg', { viewBox: `0 0 ${weeks * (cell + gap) + 30} ${7 * (cell + gap) + 20}`, class: 'pl-heatmap', role: 'img', 'aria-label': 'Heatmapa dni nauki' });
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const start = new Date(today); start.setDate(start.getDate() - (weeks - 1) * 7 - ((today.getDay() + 6) % 7));
    const months = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
    let lastMonth = -1;
    for (let w = 0; w < weeks; w++) for (let d = 0; d < 7; d++) {
      const day = new Date(start); day.setDate(start.getDate() + w * 7 + d);
      if (day > today) continue;
      const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
      const m = minutes[key] ?? 0;
      const level = m === 0 ? 0 : m < 10 ? 0.3 : m < 30 ? 0.55 : m < 60 ? 0.8 : 1;
      const rect = svgEl('rect', { x: 28 + w * (cell + gap), y: 14 + d * (cell + gap), width: cell, height: cell, rx: 1, class: level ? 'pl-heat-on' : 'pl-heat-off', 'fill-opacity': level || 1 });
      const title = svgEl('title'); title.textContent = `${key}: ${m} min`; rect.append(title); svg.append(rect);
      if (d === 0 && day.getMonth() !== lastMonth) { lastMonth = day.getMonth(); const t = svgEl('text', { x: 28 + w * (cell + gap), y: 10, class: 'pl-axis' }); t.textContent = months[lastMonth]; svg.append(t); }
    }
    ['pn', 'śr', 'pt'].forEach((label, i) => { const t = svgEl('text', { x: 0, y: 24 + i * 2 * (cell + gap), class: 'pl-axis' }); t.textContent = label; svg.append(t); });
    return svg;
  }
  function chartFrame(width, height, yLabels) {
    const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, class: 'pl-chart' });
    for (const [value, y] of yLabels) { svg.append(svgEl('line', { x1: 36, x2: width - 8, y1: y, y2: y, class: 'pl-grid' })); const t = svgEl('text', { x: 2, y: y + 4, class: 'pl-axis' }); t.textContent = value; svg.append(t); }
    return svg;
  }
  function calibration(buckets) {
    const W = 360, H = 260, x = c => 36 + (c / 100) * (W - 52), y = a => 12 + (1 - a) * (H - 40);
    const svg = chartFrame(W, H, [0, 0.5, 1].map(a => [`${a * 100}%`, y(a)]));
    svg.append(svgEl('line', { x1: x(0), y1: y(0), x2: x(100), y2: y(1), class: 'pl-ideal' }));
    for (const b of buckets) {
      const t = svgEl('text', { x: x(b.stop) - 8, y: H - 10, class: 'pl-axis' }); t.textContent = `${b.stop}%`; svg.append(t);
      if (!b.n) continue;
      const acc = b.correct / b.n;
      svg.append(svgEl('circle', { cx: x(b.stop), cy: y(acc), r: Math.min(12, 4 + Math.sqrt(b.n) * 1.5), class: 'pl-point' }));
      const n = svgEl('text', { x: x(b.stop) + 10, y: y(acc) - 6, class: 'pl-axis' }); n.textContent = `${Math.round(acc * 100)}% (n=${b.n})`; svg.append(n);
    }
    if (!buckets.some(b => b.n)) { const t = svgEl('text', { x: 80, y: H / 2, class: 'pl-axis' }); t.textContent = 'Brak odpowiedzi z deklarowaną pewnością'; svg.append(t); }
    return svg;
  }
  function forgetting(curve) {
    const W = 360, H = 220, lo = 0.5, x = d => 36 + (d / 30) * (W - 52), y = r => 12 + (1 - (r - lo) / (1 - lo)) * (H - 40);
    const svg = chartFrame(W, H, [0.5, 0.75, 1].map(r => [`${r * 100}%`, y(r)]));
    svg.append(svgEl('line', { x1: x(0), x2: x(30), y1: y(0.9), y2: y(0.9), class: 'pl-ideal' }));
    const pts = curve.filter(p => p.r !== null).map(p => `${x(p.day)},${y(Math.max(lo, p.r))}`).join(' ');
    svg.append(svgEl('polyline', { points: pts, class: 'pl-line' }));
    for (const d of [0, 7, 14, 30]) { const t = svgEl('text', { x: x(d) - 8, y: H - 10, class: 'pl-axis' }); t.textContent = d ? `+${d} dni` : 'dziś'; svg.append(t); }
    return svg;
  }

  // ── Słowniczek ───────────────────────────────────────────────────────────
  function mountGlossary(container, signal) {
    const { error, body } = frame(container, 'Słowniczek PL/EN', 'Najważniejsze pojęcia z Twoich lekcji, z angielskim odpowiednikiem i jednym zdaniem wyjaśnienia.');
    let data = null, query = '';
    const toolbar = el('div', 'pl-toolbar'), list = el('div');
    const search = el('input', 'pl-input'); search.placeholder = 'Szukaj pojęcia…';
    search.addEventListener('input', () => { query = search.value.toLowerCase(); draw(); });
    toolbar.append(search); body.append(toolbar, list);
    makeButton(toolbar, 'Uzupełnij z nowych lekcji', async () => { error.textContent = ''; data = await ctx.call('glossary-build'); draw(); }, signal, {}, t => { error.textContent = t; });
    function draw() {
      list.replaceChildren();
      const rows = (data?.glossary ?? []).filter(g => !query || [g.pl, g.en, g.def, g.topic].some(v => String(v).toLowerCase().includes(query))).sort((a, b) => a.pl.localeCompare(b.pl, 'pl'));
      if (!rows.length) { list.append(el('p', 'pl-muted', data?.glossary?.length ? 'Nic nie pasuje.' : 'Słowniczek jest pusty. Kliknij „Uzupełnij z nowych lekcji”.')); return; }
      const table = el('table', 'pl-table'); const head = el('tr');
      for (const h of ['Polski', 'English', 'Znaczenie', 'Temat']) head.append(el('th', '', h));
      table.append(head);
      for (const g of rows) { const tr = el('tr'); tr.append(el('td', 'pl-term', g.pl), el('td', 'pl-en', g.en), el('td', '', g.def)); const td = el('td'); const a = el('button', 'pl-crumb', g.topic); a.type = 'button'; a.addEventListener('click', () => ctx.app.openSession(g.sessionId)); td.append(a); tr.append(td); table.append(tr); }
      list.append(table);
    }
    ctx.call('overview').then(v => { data = v; if (!signal.aborted) draw(); }).catch(e => { error.textContent = message(e); });
    return () => {};
  }

  // ── Paleta poleceń ───────────────────────────────────────────────────────
  async function openPalette() {
    const data = await ctx.call('overview').catch(() => ({ topics: [] }));
    const go = href => () => window.location.assign(href);
    const items = [
      { label: 'Nowa lekcja', hint: 'strona główna', run: go('/') },
      { label: 'Szafa', hint: 'widok', run: () => ctx.app.openView('szafa') },
      { label: 'Statystyki', hint: 'widok', run: () => ctx.app.openView('statystyki') },
      { label: 'Słowniczek PL/EN', hint: 'widok', run: () => ctx.app.openView('slowniczek') },
      { label: 'Fiszki', hint: 'widok', run: go('/plugins/flashcards/library') },
      { label: 'Stacking', hint: 'widok', run: go('/plugins/stacking/stacking') },
      { label: 'Tryb skupienia (Pomodoro)', hint: 'akcja', run: () => toggleFocus() },
    ];
    const paths = new Set();
    for (const t of data.topics) if (t.path) { const parts = t.path.split('/'); for (let i = 1; i <= parts.length; i++) paths.add(parts.slice(0, i).join('/')); }
    for (const p of [...paths].sort()) items.push({ label: p.replaceAll('/', ' › '), hint: 'szuflada', run: () => { pendingPath = p.split('/'); ctx.app.openView('szafa'); } });
    for (const t of data.topics) items.push({ label: t.title || 'Bez tytułu', hint: t.path ? `temat · ${t.path}` : 'temat', run: () => ctx.app.openSession(t.id) });
    let handle = null;
    handle = ctx.ui.openDialog({ title: 'Przejdź do…', content: content => {
      const input = el('input', 'pl-input pl-palette-input'); input.placeholder = 'Wpisz nazwę tematu, szuflady albo widoku';
      const list = el('div', 'pl-palette-list'); content.append(input, list);
      let shown = [], active = 0;
      const pick = item => { handle?.dispose?.(); item.run(); };
      const draw = () => {
        const q = input.value.toLowerCase().trim();
        shown = items.filter(i => !q || `${i.label} ${i.hint}`.toLowerCase().includes(q)).slice(0, 12); active = Math.min(active, Math.max(0, shown.length - 1));
        list.replaceChildren(...shown.map((item, i) => { const b = el('button', `pl-palette-item${i === active ? ' pl-active' : ''}`); b.type = 'button'; b.append(el('span', '', item.label), el('span', 'pl-muted', item.hint)); b.addEventListener('click', () => pick(item)); return b; }));
      };
      input.addEventListener('input', () => { active = 0; draw(); });
      input.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(shown.length - 1, active + 1); draw(); }
        if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); draw(); }
        if (e.key === 'Enter' && shown[active]) { e.preventDefault(); pick(shown[active]); }
      });
      draw(); setTimeout(() => input.focus(), 0);
    } }, { signal: ctx.signal });
  }

  // ── Tryb skupienia z Pomodoro ────────────────────────────────────────────
  let focus = null;
  function toggleFocus() {
    if (focus) { focus.stop(); return; }
    const box = el('div', 'pl-focus'); box.setAttribute('role', 'timer');
    const phaseLabel = el('span', 'pl-focus-phase'), clock = el('span', 'pl-focus-clock'), buttons = el('span', 'pl-focus-buttons');
    box.append(phaseLabel, clock, buttons); document.body.append(box);
    const phases = [{ name: 'Nauka', minutes: 25 }, { name: 'Przerwa', minutes: 5 }];
    let phase = 0, left = phases[0].minutes * 60, running = true, rounds = 0;
    const draw = () => { phaseLabel.textContent = `${phases[phase].name}${rounds ? ` · ukończone: ${rounds}` : ''}`; clock.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`; pause.textContent = running ? 'Pauza' : 'Wznów'; };
    const pause = el('button', 'pl-focus-btn'); pause.type = 'button'; pause.addEventListener('click', () => { running = !running; draw(); });
    const end = el('button', 'pl-focus-btn', 'Zakończ'); end.type = 'button'; end.addEventListener('click', () => focus?.stop());
    buttons.append(pause, end);
    const notify = text => { try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Nauka', { body: text }); } catch { /* ignore */ } };
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission().catch(() => {});
    const timer = setInterval(() => {
      if (!running) return;
      left--;
      if (left <= 0) {
        if (phase === 0) rounds++;
        phase = 1 - phase; left = phases[phase].minutes * 60;
        notify(phase === 1 ? 'Koniec 25 minut. Zrób 5 minut przerwy.' : 'Przerwa skończona. Wracamy do nauki.');
      }
      draw();
    }, 1000);
    document.documentElement.classList.add('pl-focus-mode');
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
    focus = { stop() { clearInterval(timer); box.remove(); document.documentElement.classList.remove('pl-focus-mode'); if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {}); focus = null; } };
    draw();
  }

  regs.push(ctx.registerView({ id: 'szafa', name: 'Szafa', mount: mountCabinet }));
  regs.push(ctx.registerView({ id: 'statystyki', name: 'Statystyki', mount: mountStats }));
  regs.push(ctx.registerView({ id: 'slowniczek', name: 'Słowniczek', mount: mountGlossary }));
  const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  regs.push(ctx.registerAction({ id: 'open-szafa', name: 'Szafa', icon: icon('M4 3h16v18H4zM4 9h16M4 15h16M10 6h4M10 12h4M10 18h4'), run: () => ctx.app.openView('szafa') }));
  regs.push(ctx.registerAction({ id: 'open-statystyki', name: 'Statystyki', icon: icon('M4 20V10M10 20V4M16 20v-7M22 20H2'), run: () => ctx.app.openView('statystyki') }));
  regs.push(ctx.registerAction({ id: 'open-slowniczek', name: 'Słowniczek', icon: icon('M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-4a2 2 0 0 0-2 2'), run: () => ctx.app.openView('slowniczek') }));
  regs.push(ctx.registerAction({ id: 'palette', name: 'Paleta poleceń', shortcut: { scope: 'app', defaultBinding: 'mod+shift+k' }, run: () => { void openPalette(); } }));
  regs.push(ctx.registerAction({ id: 'focus', name: 'Tryb skupienia', icon: icon('M12 8v4l2 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'), shortcut: { scope: 'app', defaultBinding: 'mod+shift+u' }, run: () => toggleFocus() }));
  for (const id of ['open-szafa', 'open-statystyki', 'open-slowniczek']) regs.push(ctx.placeAction({ id: `${id}-sidebar`, actionId: id, location: 'sidebar' }));
  regs.push(ctx.placeAction({ id: 'focus-top', actionId: 'focus', location: 'top-bar', sessions: ['teaching', 'practice'] }));
  const dispose = () => { focus?.stop(); for (const u of regs.splice(0).reverse()) u?.(); };
  ctx.cleanup?.(dispose); return dispose;
}
