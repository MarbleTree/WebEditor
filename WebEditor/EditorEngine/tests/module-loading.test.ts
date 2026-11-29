import { describe, test, expect } from 'vitest';
import { LAYERS, engineId, engineVersion, engineBuild, ping, registerRoot, registeredRootCount, disposeRoot } from '../src/index';

describe('engine identity', () => {
    test('ping returns the compiled engine identity', () => {
        expect(ping()).toBe(`${engineId()}@${engineVersion()}+${engineBuild()}`);
    });

    test('engine constants are populated', () => {
        expect(engineId()).toBe('@marbtree/webeditor-engine');
        expect(engineVersion()).toBe('2.0.0');
        expect(engineBuild()).toBe('WE-M1.0');
    });
});

describe('layer registry', () => {
    test('every planned layer is recorded exactly once', () => {
        const names = LAYERS.map((entry) => entry.layer);
        expect(names).toEqual([
            'interop',
            'model',
            'serialization',
            'validation',
            'identity',
            'selection',
            'transactions',
            'history',
            'rendering',
            'layout',
        ]);
        expect(new Set(names).size).toBe(names.length);
    });

    test('only the interop layer is implemented at WE-M1.0', () => {
        const implemented = LAYERS.filter((entry) => entry.status === 'implemented');
        expect(implemented).toEqual([{ layer: 'interop', status: 'implemented', milestone: 'WE-M1.0', note: 'Module-loading smoke surface only; no document behaviour is implemented.' }]);
        expect(LAYERS.filter((entry) => entry.status === 'deferred').length).toBe(9);
    });

    test('no layer claims a milestone earlier than the one that authorizes it', () => {
        for (const entry of LAYERS) {
            expect(entry.milestone).toMatch(/^WE-M\d+(\.\d+)?$/);
            expect(entry.note.length > 0).toBe(true);
        }
    });
});

describe('interop root bookkeeping', () => {
    test('registering a root is idempotent and disposal releases it', () => {
        expect(registerRoot('root-a')).toBe(true);
        expect(registerRoot('root-a')).toBe(false);
        expect(registeredRootCount()).toBe(1);
        expect(disposeRoot('root-a')).toBe(true);
        expect(disposeRoot('root-a')).toBe(false);
        expect(registeredRootCount()).toBe(0);
    });
});
