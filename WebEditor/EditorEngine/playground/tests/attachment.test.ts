// @vitest-environment jsdom
// WE-M1.4-P.2-CP0 (C02): the asynchronous attachment and disposal contract.
//
// R1 F05 made a *published* host releasable. C02 covers the window before publication: the attach has already claimed
// a container in the page's mind but is still importing its engine module, so there is no host for a disposal to replace
// and no attach counter for a newer attach to overtake. Every attach attempt and every disposal path therefore moves
// one lifecycle counter, and the page supplies an attachment token so a disposal can name the attempt it owns.
//
// These tests are deterministic without a production seam because the detach path contains no await: starting an attach
// and then calling detach without awaiting it is guaranteed to be observed by the attach's post-import recheck, which
// is exactly the interleaving a real navigation produces.

import { describe, afterEach, test, expect } from 'vitest';
import { registerRoot, disposeRoot, registeredRootCount } from '../../src/index';
import { wePlaygroundAttach, wePlaygroundCommand } from '../src/index';

// Resolved by the module that performs the import (playground/src/index.ts), not by this file.
const ENGINE_URL = '../../src/index';

let stageSequence = 0;
let tokenSequence = 0;
/** The token the most recent attach attempt in the current test used, so afterEach can release what it started. */
let currentToken: string | null = null;

function newStage(): HTMLElement {
    stageSequence += 1;
    const container = document.createElement('div');
    container.id = `cp0-stage-${stageSequence}`;
    document.body.appendChild(container);
    return container;
}

function newToken(): string {
    tokenSequence += 1;
    currentToken = `cp0-attachment-${tokenSequence}`;
    return currentToken;
}

async function command(command: string, token: string, argument: string | null = null) {
    return await wePlaygroundCommand(ENGINE_URL, command, argument, token);
}

afterEach(async () => {
    // Release whatever the test left attached, so the next test starts from a clean module. A refusal here is fine:
    // it means the test already released the host, or the attempt it owned was already superseded.
    if (currentToken !== null) {
        await wePlaygroundCommand(ENGINE_URL, 'detach', null, currentToken);
    }
    currentToken = null;
});

describe('pending attachment lifecycle (CP0 C02)', () => {

    test('a disposal during the engine import invalidates the attach before it can publish', async () => {
        const container = newStage();
        const token = newToken();
        const before = registeredRootCount();

        // Started, not awaited: the attach is suspended at its engine import.
        const pending = wePlaygroundAttach(ENGINE_URL, container.id, token);
        // The component is disposed while that import is in flight. This call has no await inside it, so it completes
        // before the import resolves.
        const released = await wePlaygroundCommand(ENGINE_URL, 'detach', null, token);

        const attached = await pending;
        expect(attached.attachedNow).toBe(false);
        expect(attached.error).toBe('a newer attach or a disposal superseded this one');
        expect(attached.attached).toBe(false);
        expect(attached.hasDocument).toBe(false);

        // Nothing was registered, and the container was never written into.
        expect(registeredRootCount()).toBe(before);
        expect(container.childNodes.length).toBe(0);
        expect(released.kind).toBe('summary');
    });

    test('a superseded attach cannot be revived by a later command', async () => {
        const container = newStage();
        const token = newToken();
        const before = registeredRootCount();
        const pending = wePlaygroundAttach(ENGINE_URL, container.id, token);
        await wePlaygroundCommand(ENGINE_URL, 'detach', null, token);
        await pending;

        const summary = await command('summary', token);
        expect(summary.kind).toBe('summary');
        if (summary.kind === 'summary') {
            expect(summary.summary.attached).toBe(false);
            expect(summary.summary.hasDocument).toBe(false);
        }
        expect(registeredRootCount()).toBe(before);
    });

    test('a caller that did not start the pending attach cannot release it', async () => {
        const container = newStage();
        const token = newToken();
        const pending = wePlaygroundAttach(ENGINE_URL, container.id, token);

        // An obsolete component disposing at the same moment.
        const refused = await wePlaygroundCommand(ENGINE_URL, 'detach', null, 'someone-elses-attachment');
        expect(refused.kind).toBe('refusal');

        // The pending attach is untouched and still publishes.
        const attached = await pending;
        expect(attached.attachedNow).toBe(true);
        expect(attached.error).toBe(null);
    });

    test('a container taken out of the page during the import is not attached to', async () => {
        const container = newStage();
        const token = newToken();
        const before = registeredRootCount();

        const pending = wePlaygroundAttach(ENGINE_URL, container.id, token);
        container.remove();

        const attached = await pending;
        expect(attached.attachedNow).toBe(false);
        expect(attached.error).toBe('the container element is no longer in the page');
        expect(registeredRootCount()).toBe(before);
    });

    test('a replacement container carrying the same id is not the element the page named', async () => {
        const original = newStage();
        const token = newToken();
        const before = registeredRootCount();

        const pending = wePlaygroundAttach(ENGINE_URL, original.id, token);

        // Same id, different element: what a re-rendered Blazor subtree looks like.
        const replacement = document.createElement('div');
        replacement.id = original.id;
        original.replaceWith(replacement);

        const attached = await pending;
        expect(attached.attachedNow).toBe(false);
        expect(attached.error).toBe('the container element is no longer in the page');
        expect(registeredRootCount()).toBe(before);
        expect(replacement.childNodes.length).toBe(0);
    });

    test('two competing attaches: only the later one publishes', async () => {
        const container = newStage();
        const before = registeredRootCount();

        const first = wePlaygroundAttach(ENGINE_URL, container.id, newToken());
        const second = wePlaygroundAttach(ENGINE_URL, container.id, newToken());

        const firstOutcome = await first;
        const secondOutcome = await second;

        expect(firstOutcome.attachedNow).toBe(false);
        expect(firstOutcome.error).toBe('a newer attach or a disposal superseded this one');
        expect(secondOutcome.attachedNow).toBe(true);
        expect(registeredRootCount()).toBe(before + 1);
    });

    test('an obsolete component cannot release the host a newer component published', async () => {
        const container = newStage();
        const obsoleteToken = newToken();
        const first = await wePlaygroundAttach(ENGINE_URL, container.id, obsoleteToken);
        expect(first.attachedNow).toBe(true);

        // A newer component replaces the host.
        const currentToken2 = newToken();
        const second = await wePlaygroundAttach(ENGINE_URL, container.id, currentToken2);
        expect(second.attachedNow).toBe(true);
        const rootsAfterReplacement = registeredRootCount();

        // The obsolete component's disposal arrives late.
        const refused = await wePlaygroundCommand(ENGINE_URL, 'detach', null, obsoleteToken);
        expect(refused.kind).toBe('refusal');
        expect(registeredRootCount()).toBe(rootsAfterReplacement);

        // The newer component still owns the host.
        const summary = await command('summary', currentToken2);
        if (summary.kind === 'summary') {
            expect(summary.summary.attached).toBe(true);
        } else {
            throw new Error('expected a summary envelope, got ' + summary.kind);
        }
    });

    test('a second detach disposes nothing and keeps the accepted refusal', async () => {
        const container = newStage();
        const token = newToken();
        expect((await wePlaygroundAttach(ENGINE_URL, container.id, token)).attachedNow).toBe(true);
        const rootsAfterAttach = registeredRootCount();

        const first = await wePlaygroundCommand(ENGINE_URL, 'detach', null, token);
        expect(first.kind).toBe('summary');
        expect(registeredRootCount()).toBe(rootsAfterAttach - 1);

        // Nothing is live and nothing is in flight, so the second disposal is the refusal the P.1 contract already
        // defines rather than a second release: it cannot throw, and it cannot move the root count again.
        const second = await wePlaygroundCommand(ENGINE_URL, 'detach', null, token);
        expect(second.kind).toBe('refusal');
        if (second.kind === 'refusal') {
            expect(second.code).toBe('playground.notAttached');
        }
        expect(registeredRootCount()).toBe(rootsAfterAttach - 1);
    });

    test('the same attachment reattaching to the same element reuses the host', async () => {
        const container = newStage();
        const token = newToken();
        const first = await wePlaygroundAttach(ENGINE_URL, container.id, token);
        const rootsAfterFirst = registeredRootCount();
        expect(first.attachedNow).toBe(true);

        const second = await wePlaygroundAttach(ENGINE_URL, container.id, token);
        expect(second.attachedNow).toBe(false);
        expect(second.error).toBe(null);
        expect(registeredRootCount()).toBe(rootsAfterFirst);
    });

    test('a different attachment replaces the host and releases the old engine root', async () => {
        const container = newStage();
        const before = registeredRootCount();
        expect((await wePlaygroundAttach(ENGINE_URL, container.id, newToken())).attachedNow).toBe(true);
        expect(registeredRootCount()).toBe(before + 1);

        const replacement = newToken();
        expect((await wePlaygroundAttach(ENGINE_URL, container.id, replacement)).attachedNow).toBe(true);
        expect(registeredRootCount()).toBe(before + 1);
    });

    test('an attach without a token is refused rather than guessed at', async () => {
        const container = newStage();
        const before = registeredRootCount();
        for (const missing of [null, '']) {
            const attached = await wePlaygroundAttach(ENGINE_URL, container.id, missing);
            expect(attached.attachedNow).toBe(false);
            expect(attached.error).toBe('attach needs an attachment token');
        }
        expect(registeredRootCount()).toBe(before);
    });
});
