# CLAUDE.md – fork Learn Harnessa dla Bartłomieja

Ten plik czyta Claude Code, gdy budujesz aplikację w tym folderze. Lekcje go NIE widzą
(dostawca Claude Code uruchamia model z `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`), więc zasady
nauczania wpisuj w prompty w `src/agent/prompts/`, a nie tutaj.

Pełna specyfikacja: https://claude.ai/artifact/SUtasKtoNiufPREVDr5Cvv

## Cel

Osobisty nauczyciel jeden na jeden: sam szuka materiałów, ustala, co już umiem, planuje i
pilnuje powtórek. Jeden użytkownik, jeden komputer (Omarchy), dane lokalnie, kopia w Git.

Zasady w każdej funkcji:
- Rozumieć, a nie myśleć, że rozumiem: sprawdzanie pytaniami i zadaniami w nowym kontekście. Nauczyciel surowy.
- Domyślnie uczymy rozumienia na długo; tryb egzaminu włącza się ręcznie.
- Wyjaśnienia w stylu Feynmana, z prawdziwymi zastosowaniami, bez wciskania ich na siłę.
- Wszystko po polsku; ważne terminy z data science i statystyki także po angielsku.
- Prosty wygląd jak strona z 2000 r.: białe lub ciemnoszare tło, zwykły tekst, jeden kolor akcentu.

## Jak pracujemy w tym repo

- Gałąź `moj-fork`. Zdalne: `upstream` = amosblomqvist/learnharness, `origin` = fork Bartłomieja.
- **Najpierw wtyczka, potem rdzeń.** Nowe funkcje pisz jako wtyczki w `plugins/` (zob. `docs/plugin-authoring.md`).
  Rdzeń zmieniaj tylko, gdy wtyczka nie da rady, i małymi zmianami, żeby dało się wciągać poprawki z upstream.
- Nowe zasady nauczania dodawaj jako nowe pliki fragmentów promptów, a nie przepisując istniejące.
  Nowy fragment `shared/` trafia do praktyki tylko po dopisaniu go do `PRACTICE_SHARED_FRAGMENTS` w `src/agent/prompt-segments.ts`.
- `AGENTS.md` (z upstream) każe pytać o każdą decyzję. Tutaj zatwierdzonym planem jest specyfikacja:
  przy niejasności wybierz najbardziej prawdopodobną opcję i napisz, którą wybrałeś. Pytaj tylko o rzeczy, które zmieniają cel.
- Plan Pro: oszczędzaj. Uruchamiaj tylko testy dotyczące zmiany
  (`NODE_ENV=test npx tsx --test tests/<plik>.test.ts`) i `npm run typecheck`. Pełny `npm test` i `npm run build` tylko przed większym etapem.
- Po zmianie rdzenia lub wtyczek zrestartuj serwer (wtyczki nie przeładowują się same). Prompty czytane są od nowa przy każdym nowym agencie.
- Commituj po każdej zamkniętej zmianie. Nie commituj `auth.json` ani danych nauki.

## Uruchamianie

- Aplikacja „Nauka” w launcherze Omarchy: `scripts/fork/app.sh` (uruchamia serwer w tle, log w `~/.local/state/nauka/server.log`, i otwiera okno webapp). Wpis: `~/.local/share/applications/Nauka.desktop`.
- `scripts/fork/start.sh` – serwer na http://localhost:3000. Dane w `../dane`, klucze w `../auth.json` (poza repo).
- `scripts/fork/start.sh --tablet` – dostęp z tabletu przez domowe Wi‑Fi. Bez logowania, tylko w zaufanej sieci.
- `scripts/fork/install-backup-timer.sh` – jednorazowo: kopia `../dane` do Git co 30 minut (timer systemd użytkownika).
- Model: Ustawienia → Providers → External CLI → Claude Code. Mocny slot `sonnet`, tani `haiku`, wizja `sonnet`.

## Etapy

Każdy etap kończy się działającą aplikacją, w której Bartłomiej się uczy, zanim pójdziemy dalej.

### Etap 0 – instalacja i test (zrobione)
Klon, zależności, dostawca Claude Code, wtyczki Flashcards, Drawing Pad, Session Notes. Do zrobienia przez Bartłomieja:
pobranie Parakeet (Ustawienia → dyktowanie) i pierwsza lekcja „drzewa regresyjne”.

### Etap 1 – dopasowanie (zrobione, do przetestowania)
- Pewność w procentach: 0% nie rozumiem, 30% coś kojarzę, 50% kojarzę i strzelam, 80% raczej wiem, 100% jestem pewny
  (`CONFIDENCE_STOPS` w `src/core/question-core.ts`, `components/confidence-rail.tsx`, `shared/25-confidence.md`).
- Prompt `shared/12-learner-profile.md`: polski + angielskie terminy, surowy nauczyciel, Feynman, zmiana sposobu tłumaczenia
  po 2–3 nieudanych próbach, pismo odręczne najpierw przepisane do LaTeX-a i potwierdzone.
- Motywy „HTML 2000” i „HTML 2000 Dark” w `src/core/themes.ts`.
- Kopia zapasowa: `../dane` to repo Git, `scripts/fork/backup-data.sh` + timer systemd.
- Do sprawdzenia przez Bartłomieja: Drawing Pad na tablecie Samsung z S Pen przez Wi‑Fi.

### Etap 2 (zrobione, do przetestowania)
Interfejs i Ustawienia po polsku. Fiszki: `plugins/flashcards` (limit `dailyMinutes`, `extend-time`, kolejność wg retrievability,
tryb urlopu, `pending` + `approve-cues`, `check-card`, `import-stacking`). Stacking: `plugins/stacking` (przekazuje linijki do Fiszek
przez `core-plugin-data/stacking/outbox.json`). Tryb egzaminu: pole na stronie głównej (`components/home.tsx`), prompt
`shared/13-exam-mode.md`, import PPTX/DOCX/ODT przez LibreOffice i ipynb w `src/server/office-convert.ts`. Zdjęcia odręczne: wklejane do czatu.
- Fiszki (wtyczka Flashcards, FSRS‑6, 90% retencji): aplikacja proponuje, ja zatwierdzam; własne fiszki sprawdzane przez Claude;
  limit 30 min dziennie z przyciskiem „chcę dłużej”, najpierw karty najbliższe zapomnienia; tryb urlopu sam po 2–3 dniach
  nieobecności, zaległości wracają stopniowo; każde ustawienie FSRS z krótkim wyjaśnieniem.
- Stacking (nowa wtyczka): materiał dzielony na krótkie linijki, każdą zapisuję własnymi słowami; odtwarzam 1, potem 1–2, 1–3…
  dyktując, Claude sprawdza pominięcia; na koniec propozycja przerwy i przeniesienia linijek do fiszek.
- Tryb egzaminu: pole „to na egzamin”, pliki PDF, PPTX, DOCX, ipynb, zdjęcia egzaminów i notatek odręcznych.
  PPTX/DOCX → PDF przez LibreOffice, ipynb → tekst z kodem i wynikami, pismo odręczne czyta Claude z obrazu.

### Pulpit (zrobione, do przetestowania)
Wtyczka `plugins/pulpit`: Szafa (szafki/szuflady/tematy, ścieżki „Dziedzina/Szuflada/…” przypisuje tani model, ręczne „Przełóż…”),
Statystyki (heatmapa, seria, czas, kalibracja pewności, krzywa zapominania FSRS), Słowniczek PL/EN, paleta Ctrl+Shift+K,
tryb skupienia z Pomodoro Ctrl+Shift+U. Graf: kolor węzłów = opanowanie z Fiszek (`/api/graph/mastery`, `lib/mastery.ts`).

### Etap 3
- Uruchamianie kodu z notatników w osobnym, odizolowanym środowisku Pythona.
- Mapa wiedzy: kategorie (matematyka, historia, AI…) tworzone automatycznie; węzeł = temat, w środku śledzone mniejsze pojęcia.
- Kalendarz tylko w aplikacji („wolny termin” = brak innej zaplanowanej nauki), przypomnienia jako powiadomienia na pulpicie Omarchy.
- Statystyki: seria dni nauki i heatmapa jak we wtyczce do Anki.
- Polecane źródła: tylko YouTube PL/EN i krótkie artykuły (do ok. 10 min), przystępne omówienia zamiast prac naukowych,
  każdy link sprawdzany przed pokazaniem; w historii Polska i Europa, sporne tematy z kilku stron. Wymaga klucza wyszukiwarki (Tavily lub Brave, darmowy plan).
- Dopasowanie wyjaśnień: wnioski z nieudanych pytań sprawdzających zapisywane i używane dalej.

### Etap 4 (później)
telefon, zewnętrzny kalendarz, Mathpix.

## Ryzyka do pamiętania
- Limity Pro: budowa i 2–3 h nauki dziennie z tej samej puli. Proste zadania na `haiku`.
- Claude Code nie gwarantuje rozliczania tylko z subskrypcji – sprawdzić zużycie po pierwszym tygodniu.
- Licencja AGPL‑3.0: przy udostępnianiu innym kod musi być otwarty.
