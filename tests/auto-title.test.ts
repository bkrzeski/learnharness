import { test } from "node:test";
import assert from "node:assert/strict";
import { autoTitleAfterTurn, cleanTitle, titleIsAutomatic } from "../src/server/auto-title.ts";
import { titleFromPrompt } from "../src/core/contracts.ts";
import type { ChatRecord } from "../src/core/contracts.ts";

const first = "# Temat: Statystyka dla analityka danych\n\nChcę zrozumieć prawdopodobieństwo warunkowe.";
const make = (title: string) => ({ id: "c1", title, createdAt: "", updatedAt: "", messages: [
	{ role: "user", content: first },
	{ role: "assistant", content: [{ type: "text", text: "Zacznijmy od tabeli krzyżowej i P(A|B)." }] },
] }) as unknown as ChatRecord;

const fakeEngine = (reply: string) => ({
	model: { provider: "fake", id: "m" },
	streamFn: () => (async function* () { yield { type: "done", message: { content: [{ type: "text", text: reply }] } }; })(),
}) as never;

test("only titles taken from the first prompt are automatic", () => {
	assert.equal(titleIsAutomatic(make(titleFromPrompt(first))), true);
	assert.equal(titleIsAutomatic(make("Untitled session")), true);
	assert.equal(titleIsAutomatic(make("Moja nazwa")), false);
});

test("cleanTitle strips quotes, labels and trailing dots", () => {
	assert.equal(cleanTitle("Tytuł: „Prawdopodobieństwo warunkowe”."), "Prawdopodobieństwo warunkowe");
	assert.equal(cleanTitle(""), null);
});

test("retitles an automatic title and never a manual one", async () => {
	for (const [title, expected] of [[titleFromPrompt(first), "Prawdopodobieństwo warunkowe w tabelach"], ["Moja nazwa", "Moja nazwa"]] as const) {
		const rec = make(title);
		autoTitleAfterTurn({ chatId: "c1", getChat: () => rec, renameChat: (_id, t) => { rec.title = t; }, remember: () => {}, auto: () => ({}), engine: () => fakeEngine("Prawdopodobieństwo warunkowe w tabelach") });
		await new Promise((r) => setTimeout(r, 20));
		assert.equal(rec.title, expected);
	}
});

test("a title set automatically stays automatic until renamed by hand", () => {
	const rec = make("Statystyka: populacja a próba");
	assert.equal(titleIsAutomatic(rec, { c1: "Statystyka: populacja a próba" }), true);
	assert.equal(titleIsAutomatic(rec, { c1: "Coś innego" }), false);
});
