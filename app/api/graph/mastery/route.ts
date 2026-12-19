/**
 * Fork: GET /api/graph/mastery → { nodes: { [propositionId]: number } } —
 * the current FSRS recall probability (0–1) of each graph proposition that
 * has reviewed Fiszki cards. Read-only; nodes without reviews are absent.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { PATHS } from "@/config";
import { masteryFromFlashcards } from "@/lib/mastery";

export const dynamic = "force-dynamic";

export async function GET() {
	let data = null;
	try {
		data = JSON.parse(fs.readFileSync(path.join(/* turbopackIgnore: true */ PATHS.data, "core-plugin-data", "flashcards", "flashcards.json"), "utf8"));
	} catch { /* no Fiszki yet */ }
	return Response.json({ nodes: masteryFromFlashcards(data) });
}
