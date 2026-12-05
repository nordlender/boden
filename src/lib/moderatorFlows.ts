// The three moderator flows and their steps, shown by FlowProgress at the top
// of every page in a flow so a volunteer always knows which flow they are in
// and how far along it they are. Each page passes the flow and the index of
// the step it represents; the last step of each flow is the "done" state.
export type ModeratorFlow = 'review' | 'retrieve' | 'return';

export const flowLabels: Record<ModeratorFlow, string> = {
	review: 'Review',
	retrieve: 'Retrieve',
	return: 'Return',
};

export const flowSteps: Record<ModeratorFlow, readonly string[]> = {
	// /moderator/requests → /moderator/review/[code] → the same page after accept/reject
	review: ['Requests', 'Review', 'Decided'],
	// /moderator/retrieve → hub (scheduled) → count → hub (?confirmed=1)
	retrieve: ['Look up', 'Pick', 'Count', 'Handed over'],
	// hub (active) → /moderator/return/[id] → hub (?returned=1)
	return: ['Order', 'Count', 'Returned'],
};
