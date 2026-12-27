import { ENGINE_ID, ENGINE_VERSION, ENGINE_BUILD } from './version';
import { INTEROP_LAYER, ping, registerRoot, registeredRootCount, disposeRoot } from './interop/bootstrap';
import { MODEL_LAYER } from './model/index';
import { SERIALIZATION_LAYER } from './serialization/index';
import { VALIDATION_LAYER } from './validation/index';
import { IDENTITY_LAYER } from './identity/index';
import { SELECTION_LAYER } from './selection/index';
import { TRANSACTIONS_LAYER, applyTransaction, isOwnedMapping, mapPosition, mapSelection } from './transactions/index';
import { HISTORY_LAYER, createHistory, isOwnedHistory, evaluateGrouping, normalizeGroupingPolicy } from './history/index';
import { RENDERING_LAYER } from './rendering/index';
import { LAYOUT_LAYER } from './layout/index';
import { loadDocument, validateDocument, serializeDocument, createSnapshot, walk, findById, resolveAddress, getParent, getAncestors, getChildAddresses, getSiblingAddresses, findRegistryEntry, resolveReferences, snapshotAddress } from './api';
import { createPosition, resolvePosition, comparePositions, normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection, selectRange } from './api';
import { isOwnedSnapshot } from './snapshot/snapshot';

export const LAYERS = [
    INTEROP_LAYER,
    MODEL_LAYER,
    SERIALIZATION_LAYER,
    VALIDATION_LAYER,
    IDENTITY_LAYER,
    SELECTION_LAYER,
    TRANSACTIONS_LAYER,
    HISTORY_LAYER,
    RENDERING_LAYER,
    LAYOUT_LAYER,
];

export function engineId(): string {
    return ENGINE_ID;
}

export function engineVersion(): string {
    return ENGINE_VERSION;
}

export function engineBuild(): string {
    return ENGINE_BUILD;
}

export { ping, registerRoot, registeredRootCount, disposeRoot, INTEROP_LAYER };
export { loadDocument, validateDocument, serializeDocument };
export { createSnapshot, walk, findById, resolveAddress, getParent, getAncestors, getChildAddresses, getSiblingAddresses, findRegistryEntry, resolveReferences, snapshotAddress };
export { createPosition, resolvePosition, comparePositions, normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection, selectRange };
export { isOwnedSnapshot };
export { applyTransaction, isOwnedMapping, mapPosition, mapSelection };
export { createHistory, isOwnedHistory, evaluateGrouping, normalizeGroupingPolicy };
