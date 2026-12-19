import { it } from "node:test";
import assert from "node:assert/strict";
import { notebookToMarkdown } from "../src/server/office-convert.ts";

it("fork: a notebook becomes Markdown with fenced code and its text outputs", () => {
	const nb = JSON.stringify({
		metadata: { language_info: { name: "python" } },
		cells: [
			{ cell_type: "markdown", source: ["# Drzewa\n", "Opis"] },
			{ cell_type: "code", source: "print(1+1)", outputs: [{ output_type: "stream", text: ["2\n"] }] },
			{ cell_type: "code", source: "plot()", outputs: [{ output_type: "display_data", data: { "image/png": "..." } }] },
		],
	});
	const md = notebookToMarkdown(nb)!;
	assert.match(md, /^# Drzewa\nOpis/);
	assert.match(md, /```python\nprint\(1\+1\)\n```/);
	assert.match(md, /Wynik:\n```text\n2\n```/);
	assert.match(md, /\[wykres lub obraz\]/);
	assert.equal(notebookToMarkdown("not json"), null);
});
