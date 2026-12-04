import { DEFERRED } from '../deferred';
import { applyTransaction } from './execution';
import { isOwnedMapping, mapPosition, mapSelection } from './mapping';

export const TRANSACTIONS_LAYER = {
    layer: 'transactions',
    status: DEFERRED,
    milestone: 'WE-M1.4',
    note: 'WE-M1.4.1 authorizes the command, transaction and mapping contracts, the ownership model and the resource budgets; the mutation primitives remain deferred.',
};

// The public surface of the transaction layer. The mapping construction path itself stays module-private,
// so a caller can only obtain a mapping from a transaction that actually ran.
export { applyTransaction, isOwnedMapping, mapPosition, mapSelection };
