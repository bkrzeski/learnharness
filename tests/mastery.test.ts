import { it } from "node:test";
import assert from "node:assert/strict";
import { masteryFromFlashcards } from "../lib/mastery.ts";

it("fork: mastery is the FSRS recall probability of reviewed, approved cards only", () => {
	const day = 86_400_000;
	const out = masteryFromFlashcards({ propositions: {
		a: { schedule: { state: 2, stability: 5, last_review: 0 }, cues: [{}] },
		b: { schedule: { state: 0, stability: 0, last_review: null }, cues: [{}] },
		c: { schedule: { state: 2, stability: 5, last_review: 0 }, cues: [{ pending: true }] },
	} }, 3 * day);
	assert.deepEqual(Object.keys(out), ["a"]);
	assert.ok(Math.abs(out.a! - 0.93115) < 1e-4);
});
