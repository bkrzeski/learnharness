/** Fork: FSRS-6 recall probability per graph proposition, from the Fiszki data file. */
const DAY = 86_400_000;
const DECAY = -0.1542;
const FACTOR = Math.exp(Math.log(0.9) / DECAY) - 1;

type Schedule = { state?: number; stability?: number; last_review?: number | null };
type Proposition = { schedule?: Schedule; cues?: Array<{ deleted?: boolean; pending?: boolean }> };

export function masteryFromFlashcards(data: { propositions?: Record<string, Proposition> } | null, now = Date.now()): Record<string, number> {
	const out: Record<string, number> = {};
	for (const [id, p] of Object.entries(data?.propositions ?? {})) {
		const s = p.schedule;
		if (!s || !s.state || s.last_review == null || !(Number(s.stability) > 0)) continue;
		if (!p.cues?.some((c) => !c.deleted && !c.pending)) continue;
		out[id] = Math.pow(1 + (FACTOR * Math.max(0, (now - s.last_review) / DAY)) / Number(s.stability), DECAY);
	}
	return out;
}

