// Stacking view: list → own words → cumulative recall checked by Claude → break + Fiszki.
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const message = error => error instanceof Error ? error.message : String(error);
const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M10 6h10M10 12h10M10 18h10M4 6h1M4 12h2M4 18h3"/></svg>';

export function activate(ctx) {
  const registrations = [];
  function mount(container, signal) {
    const root = el('div', 'st-root'), error = el('p', 'st-error'), body = el('div');
    error.setAttribute('role', 'alert');
    root.append(error, body); container.append(root);
    let state = null, openId = null, phase = 'own', draft = { title: '', material: '' };
    let lastResult = null, recall = '', peek = false, busy = false;
    let mounts = new AbortController();
    const button = (parent, label, action, options = {}) => {
      const slot = el('span', 'st-button'); parent.append(slot);
      ctx.ui.mountButton(slot, { label, size: 'sm', variant: 'outline', ...options, disabled: busy || !!options.disabled, onClick: async () => {
        if (busy) return; busy = true; error.textContent = ''; render();
        try { await action(); } catch (cause) { error.textContent = message(cause); } finally { busy = false; if (!signal.aborted) render(); }
      } }, { signal: mounts.signal });
    };
    const area = (parent, label, value, onInput, rows = 4) => {
      const wrap = el('label', 'st-field'); wrap.append(el('span', 'st-label', label));
      const input = el('textarea', 'st-input'); input.rows = rows; input.value = value;
      input.addEventListener('input', () => onInput(input.value));
      wrap.append(input); parent.append(wrap); return input;
    };
    const current = () => state?.sets.find(set => set.id === openId);
    function render() {
      mounts.abort(); mounts = new AbortController(); body.replaceChildren();
      if (!state) { body.append(el('p', 'st-muted', 'Wczytywanie…')); return; }
      const set = current();
      if (!set) return renderList();
      const head = el('div', 'st-toolbar');
      button(head, '← Lista', async () => { openId = null; lastResult = null; });
      head.append(el('h2', 'st-title', set.title));
      body.append(head);
      if (phase === 'own') renderOwn(set); else renderRecall(set);
    }
    function renderList() {
      body.append(el('h2', 'st-title', 'Stacking'));
      body.append(el('p', 'st-muted', 'Wklej krótki materiał. Claude podzieli go na linijki, Ty zapiszesz każdą własnymi słowami, a potem odtworzysz z pamięci 1, 1–2, 1–3… aż do końca.'));
      if (state.outbox) body.append(el('p', 'st-muted', `Czeka na import w Fiszkach: ${state.outbox}. Otwórz Fiszki i kliknij „Importuj ze Stackingu”.`));
      const form = el('div', 'st-card');
      const title = el('input', 'st-input'); title.placeholder = 'Tytuł, np. Drzewa regresyjne – podział węzła'; title.value = draft.title;
      title.addEventListener('input', () => { draft.title = title.value; });
      form.append(title);
      area(form, 'Materiał', draft.material, value => { draft.material = value; }, 8);
      const actions = el('div', 'st-toolbar'); form.append(actions);
      button(actions, 'Podziel na linijki', async () => {
        const created = await ctx.call('create', { title: draft.title, material: draft.material });
        state = created; openId = created.id; phase = 'own'; draft = { title: '', material: '' };
      }, { variant: 'default' });
      body.append(form);
      for (const set of state.sets) {
        const row = el('div', 'st-row');
        row.append(el('span', 'st-row-title', set.title), el('span', 'st-muted', `${set.reached}/${set.lines.length} linijek${set.sentAt ? ' · w Fiszkach' : ''}`));
        const actions = el('span', 'st-toolbar'); row.append(actions);
        button(actions, set.lines.every(line => line.own.trim()) ? 'Odtwarzaj' : 'Otwórz', async () => { openId = set.id; lastResult = null; recall = ''; peek = false; phase = set.lines.every(line => line.own.trim()) ? 'recall' : 'own'; });
        button(actions, 'Usuń', async () => { state = await ctx.call('delete', { id: set.id }); }, { variant: 'ghost' });
        body.append(row);
      }
    }
    function renderOwn(set) {
      body.append(el('p', 'st-muted', 'Krok 1: zapisz każdą linijkę własnymi słowami. Pisanie samemu to część zapamiętywania.'));
      set.lines.forEach((line, index) => {
        const card = el('div', 'st-card');
        card.append(el('p', 'st-line', `${index + 1}. ${line.text}`));
        const input = area(card, 'Twoimi słowami', line.own, value => { line.own = value; }, 2);
        input.addEventListener('change', () => { void ctx.call('save-own', { id: set.id, index, own: input.value }).catch(cause => { error.textContent = message(cause); }); });
        body.append(card);
      });
      const actions = el('div', 'st-toolbar'); body.append(actions);
      button(actions, 'Dalej: odtwarzanie', async () => {
        for (const [index, line] of set.lines.entries()) state = await ctx.call('save-own', { id: set.id, index, own: line.own });
        if (current().lines.some(line => !line.own.trim())) throw new Error('Uzupełnij wszystkie linijki własnymi słowami.');
        phase = 'recall'; recall = ''; lastResult = null;
      }, { variant: 'default' });
    }
    function renderRecall(set) {
      const n = set.lines.length, upto = Math.min(set.reached + 1, n);
      const range = k => k === 1 ? 'linijkę 1' : `linijki 1–${k}`;
      if (set.reached >= n) {
        const done = el('div', 'st-card');
        done.append(el('p', 'st-line', `Całość odtworzona: ${n}/${n} linijek.`), el('p', '', 'Zrób teraz przerwę, około 10 minut. Potem możesz odtworzyć całość jeszcze raz albo przenieść linijki do Fiszek, żeby wracały w powtórkach.'));
        const actions = el('div', 'st-toolbar'); done.append(actions);
        button(actions, set.sentAt ? 'Wyślij do Fiszek ponownie' : 'Przenieś do Fiszek', async () => { state = await ctx.call('send-to-flashcards', { id: set.id }); }, { variant: 'default' });
        button(actions, 'Od nowa', async () => { state = await ctx.call('restart', { id: set.id }); lastResult = null; recall = ''; });
        if (set.sentAt) done.append(el('p', 'st-muted', 'Wysłane. W Fiszkach kliknij „Importuj ze Stackingu”, a potem zatwierdź nowe karty.'));
        body.append(done); return;
      }
      body.append(el('p', 'st-muted', `Krok 2: odtwórz z pamięci ${range(upto)} po kolei, własnymi słowami. Możesz pisać albo dyktować.`));
      const card = el('div', 'st-card');
      const input = area(card, upto === 1 ? 'Linijka 1' : `Linijki 1–${upto}`, recall, value => { recall = value; }, 6);
      const actions = el('div', 'st-toolbar'); card.append(actions);
      if (typeof ctx.ui.mountDictation === 'function') {
        const slot = el('span', 'st-button'); actions.append(slot);
        ctx.ui.mountDictation(slot, { onTranscript: text => { recall = recall ? `${recall} ${text}` : text; input.value = recall; } }, { signal: mounts.signal });
      }
      button(actions, 'Sprawdź', async () => {
        const checked = await ctx.call('check-recall', { id: set.id, upto, recall });
        state = checked; lastResult = { ...checked.result, upto };
        if (checked.result.ok) { recall = ''; peek = false; }
      }, { variant: 'default' });
      button(actions, peek ? 'Ukryj linijki' : 'Podejrzyj linijki', async () => { peek = !peek; }, { variant: 'ghost' });
      body.append(card);
      if (lastResult) {
        const box = el('div', `st-card ${lastResult.ok ? 'st-ok' : 'st-bad'}`);
        box.append(el('p', 'st-line', lastResult.ok ? `Dobrze, ${lastResult.upto === 1 ? 'linijka 1 jest' : `linijki 1–${lastResult.upto} są`}. ${lastResult.upto < n ? 'Dokładamy następną.' : ''}` : 'Jeszcze nie.'));
        if (lastResult.missing.length) box.append(el('p', '', `Pominięte: ${lastResult.missing.join(', ')}`));
        if (lastResult.wrong.length) box.append(el('p', '', `Z błędem: ${lastResult.wrong.join(', ')}`));
        if (lastResult.feedback) box.append(el('p', '', lastResult.feedback));
        body.append(box);
      }
      if (peek) {
        const list = el('ol', 'st-card');
        for (const line of set.lines.slice(0, upto)) list.append(el('li', '', line.own || line.text));
        body.append(list);
      }
    }
    ctx.call('get-state').then(value => { if (!signal.aborted) { state = value; render(); } }).catch(cause => { error.textContent = message(cause); });
    render();
    return () => { mounts.abort(); root.remove(); };
  }
  registrations.push(ctx.registerView({ id: 'stacking', name: 'Stacking', mount }));
  registrations.push(ctx.registerAction({ id: 'open', name: 'Stacking', icon, run: () => ctx.app.openView('stacking') }));
  registrations.push(ctx.placeAction({ id: 'open-sidebar', actionId: 'open', location: 'sidebar' }));
  const dispose = () => { for (const unregister of registrations.splice(0).reverse()) unregister?.(); };
  ctx.cleanup?.(dispose); return dispose;
}
