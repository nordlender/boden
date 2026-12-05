// What a Delete or Set product will do, in sentences for the selection
// bar's warnings (SelectionBar.astro). Pure and dependency-free, so the
// page script imports it and it is unit tested. The data comes from
// /api/wizard/[kind]/preview (lib/productGuard.ts's preview()).
export interface ConsequencesView {
	kits: { name: string; left: number }[];
	unpublished: { title: string; reasons: string[] }[];
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

// "a", "a and b", "a, b and c", "a, b, c and 2 more"
export function nameList(names: string[], max = 3): string {
	const shown = names.slice(0, max);
	const rest = names.length - shown.length;
	if (rest > 0) return `${shown.join(', ')} and ${rest} more`;
	if (shown.length <= 1) return shown.join('');
	return `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}

export function consequenceLines(view: ConsequencesView, kind: 'item' | 'kit', count: number): string[] {
	const lines: string[] = [];
	const one = count === 1;
	if (kind === 'item' && view.kits.length > 0) {
		const subject = one ? 'This item is' : 'These items are';
		const pronoun = one ? 'it' : 'them';
		lines.push(
			`${subject} part of ${view.kits.length === 1 ? 'a kit' : plural(view.kits.length, 'kit')}: ${nameList(view.kits.map((kit) => kit.name))}. Deleting ${pronoun} removes ${pronoun} from ${view.kits.length === 1 ? 'it' : 'them'}.`,
		);
		const emptied = view.kits.filter((kit) => kit.left === 0).map((kit) => kit.name);
		if (emptied.length > 0) lines.push(`${nameList(emptied)} will be empty.`);
	}
	for (const product of view.unpublished) {
		lines.push(`${product.title} will be unpublished: ${product.reasons.join(', ')}.`);
	}
	return lines;
}
