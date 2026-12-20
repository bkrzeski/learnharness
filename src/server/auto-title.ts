/**
 * Fork: automatic, specific session titles.
 *
 * A new session is titled with the first words the learner typed. After a
 * finished turn, a session whose title is still that (or "Untitled session")
 * gets a short, specific Polish title from the cheap model. A title the
 * learner set by hand never matches, so it is never overwritten.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { normalizeContext } from "@earendil-works/pi-ai";
import { PATHS } from "../../config.ts";
import type { PiEngine } from "../agent/models.ts";
import { CLAUDE_CODE_PROVIDER } from "../core/contracts/claude-code.ts";
import { titleFromPrompt } from "../core/contracts.ts";
import type { ChatRecord } from "../core/contracts.ts";

const SYSTEM = [
	"Nadajesz tytuł sesji nauki. Tytuł po polsku, 3–7 słów, nazywa KONKRETNY temat, którego dotyczy rozmowa, a nie całą dziedzinę.",
	"Źle: „Statystyka”, „Matematyka”, „Nauka”, „Lekcja 1”. Dobrze: „Prawdopodobieństwo warunkowe i korelacja”, „Drzewa regresyjne w praktyce”, „Unia lubelska 1569”.",
	"Najważniejsze jest to, czego uczeń uczy się TERAZ (ostatnie odpowiedzi nauczyciela). Gdy sesja to cały kurs, połącz kurs z bieżącym działem, np. „Statystyka dla analityka: prawdopodobieństwo warunkowe”. Nie opisuj formy rozmowy (źle: „Mapa tematów…”, „Diagnoza wiedzy…”).",
	"Bez cudzysłowów, bez kropki na końcu, bez dat. Angielski termin tylko, gdy jest powszechnie używany (np. „Random forest”).",
	"Odpowiedz WYŁĄCZNIE tytułem.",
].join("\n");

function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content.map((p) => (p && typeof p === "object" && (p as { type?: string }).type === "text" ? String((p as { text?: unknown }).text ?? "") : "")).join(" ");
}

function trim(text: string, max: number): string {
	const one = text.replace(/\s+/g, " ").trim();
	return one.length > max ? `${one.slice(0, max)}…` : one;
}

/** The first user text and the assistant's visible replies so far. */
export function titleSource(record: Pick<ChatRecord, "messages">): { first: string; replies: string } {
	const messages = record.messages as Array<{ role?: string; content?: unknown }>;
	const first = textOf(messages.find((m) => m.role === "user")?.content);
	const replies = messages.filter((m) => m.role === "assistant").map((m) => textOf(m.content)).filter(Boolean).join("\n");
	return { first, replies };
}

/** Titles this module set, per chat: a title still equal to it is automatic. */
const autoFile = () => path.join(/* turbopackIgnore: true */ PATHS.data, "auto-titles.json");
function readAuto(): Record<string, string> {
	try { const v = JSON.parse(fs.readFileSync(autoFile(), "utf-8")); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
function rememberAuto(id: string, title: string): void {
	const all = readAuto(); all[id] = title;
	const tmp = `${autoFile()}.${process.pid}.tmp`;
	fs.writeFileSync(tmp, JSON.stringify(all, null, "\t")); fs.renameSync(tmp, autoFile());
}

/** True while the title is automatic: taken from the first prompt, or set
 *  by this module and not changed by hand since. */
export function titleIsAutomatic(record: Pick<ChatRecord, "title" | "messages"> & { id?: string }, auto: Record<string, string> = {}): boolean {
	const { first } = titleSource(record);
	return record.title === "Untitled session" || (!!first && record.title === titleFromPrompt(first)) || (!!record.id && auto[record.id] === record.title);
}

/** Retitle after the 1st, 3rd and 6th reply, then every 6th: the title
 *  follows what the session is about without a model call every turn. */
export function titleDue(replies: number): boolean {
	return replies === 1 || replies === 3 || (replies >= 6 && replies % 6 === 0);
}

export function cleanTitle(raw: string): string | null {
	const line = raw.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
	const title = line.replace(/^(tytuł|title)\s*:\s*/i, "").replace(/^["'„”«»]+|["'„”«».]+$/g, "").trim();
	if (title.length < 3 || title.length > 80) return null;
	return title;
}

/** Ask the model for a title; null when there is nothing usable. */
export async function suggestTitle(engine: PiEngine, record: Pick<ChatRecord, "messages">, signal?: AbortSignal): Promise<string | null> {
	const { first, replies } = titleSource(record);
	if (!first.trim() || !replies.trim()) return null;
	const user = `Pierwsza wiadomość ucznia:\n${trim(first, 2500)}\n\nOstatnie odpowiedzi nauczyciela:\n${trim(replies.slice(-6000), 3000)}`;
	const stream = engine.streamFn(engine.model, normalizeContext({ systemPrompt: SYSTEM, messages: [{ role: "user", content: user, timestamp: Date.now() }] }), {
		...(signal ? { signal } : {}),
		...(engine.model.provider === CLAUDE_CODE_PROVIDER ? {} : { sessionId: crypto.randomUUID() }),
	});
	let text = "";
	for await (const event of stream) {
		if (event.type === "done") text = event.message.content.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join("");
		else if (event.type === "error") return null;
	}
	return cleanTitle(text);
}

const running = new Set<string>();

/** Fire-and-forget after a turn: retitle while the title is still automatic. */
export function autoTitleAfterTurn(deps: {
	chatId: string;
	getChat: (id: string) => ChatRecord | null | undefined;
	renameChat: (id: string, title: string) => unknown;
	engine: () => PiEngine | undefined;
	remember?: (id: string, title: string) => void;
	auto?: () => Record<string, string>;
}): void {
	const { chatId } = deps;
	if (running.has(chatId)) return;
	const record = deps.getChat(chatId);
	if (!record || !titleIsAutomatic(record, (deps.auto ?? readAuto)())) return;
	const replies = (record.messages as Array<{ role?: string; content?: unknown }>).filter((m) => m.role === "assistant" && textOf(m.content).trim()).length;
	const fresh = record.title === "Untitled session" || record.title === titleFromPrompt(titleSource(record).first);
	if (!fresh && !titleDue(replies)) return;
	const engine = deps.engine();
	if (!engine) return;
	running.add(chatId);
	const before = record.title;
	void suggestTitle(engine, record, AbortSignal.timeout(120_000))
		.then((title) => {
			const now = deps.getChat(chatId);
			// The learner may have renamed it while the model was thinking.
			if (title && now && now.title === before && title !== before) {
				deps.renameChat(chatId, title);
				(deps.remember ?? rememberAuto)(chatId, title);
			}
		})
		.catch((error) => console.warn(`[auto-title ${chatId}]`, error instanceof Error ? error.message : error))
		.finally(() => running.delete(chatId));
}
