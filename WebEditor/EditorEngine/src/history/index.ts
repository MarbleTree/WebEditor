import { DEFERRED } from '../deferred';
import { createHistory, isOwnedHistory } from './history';
import { evaluateGrouping, normalizeGroupingPolicy } from './grouping';

export const HISTORY_LAYER = {
    layer: 'history',
    status: DEFERRED,
    milestone: 'WE-M1.5',
    note: 'WE-M1.5-A implements the bounded snapshot history foundation: an explicitly owned history over the engine\'s own immutable before and after snapshots, with undo and redo as snapshot adoptions under three named retention allowances. The layer stays marked deferred while browser session integration, Undo/Redo UI, inverse transactions, incremental projection and persistent history remain unauthorized; the grouping policy is defined and evaluated here but is not wired to a session.',
};

// The public surface of the history layer. The implementation behind `History` is module-private, so a caller
// can only obtain a history from `createHistory` and can only hold the states it actually activated. The
// grouping entry points are exposed because the policy is part of the contract WE-M1.5-C must honour; the
// grouping decision for a real editing session is that milestone's to make.
export { createHistory, isOwnedHistory, evaluateGrouping, normalizeGroupingPolicy };
