import { DEFERRED } from '../deferred';
import { applyTransaction } from './execution';
import { isOwnedMapping, mapPosition, mapSelection } from './mapping';

export const TRANSACTIONS_LAYER = {
    layer: 'transactions',
    status: DEFERRED,
    milestone: 'WE-M1.4',
    note: 'WE-M1.4.1 authorizes the command, transaction and mapping contracts, the ownership model and the resource budgets; WE-M1.4.2 through WE-M1.4.5 execute the seven authorized command kinds, singly and as atomic multi-command lists; the layer remains marked deferred while cross-container editing, relocation expansion and history stay unauthorized.',
};

// The public surface of the transaction layer. The mapping construction path itself stays module-private,
// so a caller can only obtain a mapping from a transaction that actually ran.
export { applyTransaction, isOwnedMapping, mapPosition, mapSelection };
