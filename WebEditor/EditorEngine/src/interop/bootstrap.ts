import { ENGINE_ID, ENGINE_VERSION, ENGINE_BUILD } from '../version';
import { IMPLEMENTED } from '../deferred';

// WE-M1.0 smoke surface only: it proves the compiled ES module can be imported by
// the Blazor host and that a call crosses the boundary. Document behaviour is deferred.
const loadedRoots = new Set<string>();

export const INTEROP_LAYER = {
    layer: 'interop',
    status: IMPLEMENTED,
    milestone: 'WE-M1.0',
    note: 'Module-loading smoke surface only; no document behaviour is implemented.',
};

export function ping(): string {
    return `${ENGINE_ID}@${ENGINE_VERSION}+${ENGINE_BUILD}`;
}

export function registerRoot(root: string): boolean {
    if (loadedRoots.has(root)) {
        return false;
    }

    loadedRoots.add(root);
    return true;
}

export function registeredRootCount(): number {
    return loadedRoots.size;
}

export function disposeRoot(root: string): boolean {
    return loadedRoots.delete(root);
}
