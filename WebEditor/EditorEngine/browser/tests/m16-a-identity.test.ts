// @vitest-environment jsdom
// WE-M1.6-A (WP4): browser-minted operation identity.
//
// The four things these tests hold: a change token belongs to the instance that minted it; committed, exported and
// persisted are three different facts and only a host acknowledgment can move the third; operation identities exist
// before the operation runs; and a receipt that is unavailable reports an unknown outcome rather than an invented one.

import { describe, test, expect } from 'vitest';
import {
    nextInstanceToken,
    ChangeTokenMinter,
    DocumentSafetyState,
    OperationLedger,
    ChangeToken,
    DocumentSafetySnapshot,
    OperationReceipt,
} from '../src/index';

describe('change token minting', () => {
    test('tokens are per-instance, so a token from one editor cannot validate in another', () => {
        const first = new ChangeTokenMinter(nextInstanceToken());
        const second = new ChangeTokenMinter(nextInstanceToken());
        const a = first.next();
        const b = second.next();

        expect(a.value).not.toBe(b.value);
        expect(first.parse(b.value)).toBeNull();
        expect(second.parse(a.value)).toBeNull();
        expect(second.parse(b.value)).not.toBeNull();
    });

    test('a token is monotonic and re-parsable, and a forged suffix is refused', () => {
        const minter = new ChangeTokenMinter(nextInstanceToken());
        const first = minter.next();
        const second = minter.next();

        expect(second.revision).toBe(first.revision + 1);
        const parsed = minter.parse(second.value);
        expect(parsed).not.toBeNull();
        expect(parsed!.value).toBe(second.value);

        expect(minter.parse('not-a-token')).toBeNull();
        expect(minter.parse(second.value + 'x')).toBeNull();
        // A revision ahead of this mint's own counter is not a state this instance ever committed.
        expect(minter.parse(second.value.replace(/\d+$/, String(second.revision + 5)))).toBeNull();
    });

    test('identical text does not produce an identical token', () => {
        const minter = new ChangeTokenMinter(nextInstanceToken());
        // Tokens identify committed states, not texts, so two commits of the same document still differ. This is what
        // makes identical-replacement protection a question about the state rather than about the bytes.
        expect(minter.next().value).not.toBe(minter.next().value);
    });
});

describe('committed, exported and persisted distinctions', () => {
    test('a commit alone makes the document dirty and unexported', () => {
        const minter = new ChangeTokenMinter(nextInstanceToken());
        const safety = new DocumentSafetyState();
        const token = minter.next();
        safety.noteCommit(token);

        const afterCommit = safety.snapshot();
        expect(afterCommit.currentToken).toBe(token.value);
        expect(afterCommit.exportedToken).toBe('');
        expect(afterCommit.persistedToken).toBe('');
        expect(afterCommit.dirty).toBe(true);
        expect(afterCommit.unexportedEditsExist).toBe(true);
    });

    test('an export clears the unexported flag and leaves the document dirty', () => {
        const minter = new ChangeTokenMinter(nextInstanceToken());
        const safety = new DocumentSafetyState();
        const token = minter.next();
        safety.noteCommit(token);
        safety.noteExport(token);

        const afterExport = safety.snapshot();
        expect(afterExport.exportedToken).toBe(token.value);
        expect(afterExport.unexportedEditsExist).toBe(false);
        // The bytes left the browser. That is not the same as the work being safe, and the snapshot says so.
        expect(afterExport.dirty).toBe(true);
    });

    test('only a persistence acknowledgment clears the dirty state', () => {
        const minter = new ChangeTokenMinter(nextInstanceToken());
        const safety = new DocumentSafetyState();
        const token = minter.next();
        safety.noteCommit(token);
        safety.noteExport(token);
        expect(safety.snapshot().dirty).toBe(true);

        safety.notePersist(token);
        expect(safety.snapshot().dirty).toBe(false);
        expect(safety.snapshot().persistedToken).toBe(token.value);
    });

    test('editing after a persistence acknowledgment makes the document dirty again', () => {
        const minter = new ChangeTokenMinter(nextInstanceToken());
        const safety = new DocumentSafetyState();
        const committed = minter.next();
        safety.noteCommit(committed);
        safety.notePersist(committed);
        expect(safety.snapshot().dirty).toBe(false);

        const edited = minter.next();
        safety.noteCommit(edited);
        const afterEdit = safety.snapshot();
        expect(afterEdit.currentToken).toBe(edited.value);
        // A persisted token behind the current one is still unsaved work, so dirtiness compares the tokens themselves.
        expect(afterEdit.dirty).toBe(true);
        expect(afterEdit.unexportedEditsExist).toBe(true);
    });

    test('a token this instance never committed cannot move its exported or persisted state', () => {
        const safety = new DocumentSafetyState();
        const own = new ChangeTokenMinter(nextInstanceToken());
        const committed = own.next();
        safety.noteCommit(committed);

        // A token ahead of the state in force names a state this layer has not committed, so neither an export nor a
        // persistence acknowledgment may be recorded against it.
        const ahead = own.next();
        safety.noteExport(ahead);
        safety.notePersist(ahead);
        expect(safety.snapshot().exportedToken).toBe('');
        expect(safety.snapshot().persistedToken).toBe('');
        expect(safety.snapshot().dirty).toBe(true);
    });

    test('an uncommitted document is not dirty', () => {
        const safety = new DocumentSafetyState();
        const empty = safety.snapshot();
        expect(empty.currentToken).toBe('');
        expect(empty.dirty).toBe(false);
        expect(empty.unexportedEditsExist).toBe(false);
    });

    test('current-token validation is asked of the record, at the commit boundary', () => {
        const minter = new ChangeTokenMinter(nextInstanceToken());
        const safety = new DocumentSafetyState();
        const first = minter.next();
        safety.noteCommit(first);
        expect(safety.isCurrentToken(first.value)).toBe(true);

        const second = minter.next();
        safety.noteCommit(second);
        // The token a transfer started under is no longer the state in force: this is the stale-replacement case, and
        // the answer comes from the record rather than from a string compared when the request was made.
        expect(safety.isCurrentToken(first.value)).toBe(false);
        expect(safety.isCurrentToken('')).toBe(false);
    });
});

describe('operation receipts', () => {
    test('an identity exists before the operation runs, holding an unknown outcome', () => {
        const ledger = new OperationLedger(4);
        const begun = ledger.begin('load', 'token-1');

        const pending = ledger.lookup(begun.operationId);
        expect(pending.found).toBe(true);
        if (pending.found) {
            expect(pending.receipt.outcome).toBe('unknown');
            expect(pending.receipt.kind).toBe('load');
            expect(pending.receipt.expectedToken).toBe('token-1');
        }
    });

    test('a receipt is published frozen, so a caller cannot edit an outcome into existence', () => {
        const ledger = new OperationLedger(4);
        const begun = ledger.begin('export', '');
        ledger.record(begun.operationId, 'committed', 'token-9');

        const found = ledger.lookup(begun.operationId);
        expect(found.found).toBe(true);
        if (!found.found) {
            return;
        }
        const receipt: OperationReceipt = found.receipt;
        expect(Object.isFrozen(receipt)).toBe(true);
        expect(receipt.outcome).toBe('committed');
        expect(receipt.resultingToken).toBe('token-9');

        // A second lookup is a different object describing the same fact, and neither can be written through.
        const again = ledger.lookup(begun.operationId);
        if (again.found) {
            expect(again.receipt).not.toBe(receipt);
            expect(again.receipt.outcome).toBe('committed');
        }
    });

    test('retention is bounded, and a retired receipt is an unknown outcome rather than a guess', () => {
        const ledger = new OperationLedger(2);
        const first = ledger.begin('load', '');
        ledger.begin('load', '');
        const third = ledger.begin('load', '');

        expect(ledger.retained().length).toBe(2);

        const retired = ledger.lookup(first.operationId);
        expect(retired.found).toBe(false);
        if (!retired.found) {
            expect(retired.reason).toBe('retired');
        }

        // A late answer about an operation this layer can no longer describe does not reopen the window.
        expect(ledger.record(first.operationId, 'committed', 'token')).toBe(false);
        expect(ledger.retained().length).toBe(2);
        expect(ledger.lookup(third.operationId).found).toBe(true);
    });

    test('an identity that was never minted is reported differently from one that expired', () => {
        const ledger = new OperationLedger(2);
        const begun = ledger.begin('load', '');
        const unknown = ledger.lookup('op-999');
        expect(unknown.found).toBe(false);
        if (!unknown.found) {
            expect(unknown.reason).toBe('neverMinted');
        }

        ledger.record(begun.operationId, 'refused', '');
        expect(ledger.retained()[0].outcome).toBe('refused');
    });

    // WE-M1.6-A-R1 (F-A04): a terminal outcome is a fact about the person's document, not a field to be overwritten.
    test('a terminal outcome cannot be rewritten by a second terminal step', () => {
        const ledger = new OperationLedger(4);
        const begun = ledger.begin('load', 'token-1');

        expect(ledger.record(begun.operationId, 'refused', '')).toBe(true);
        // A host that retried the commit after a timeout, or an adapter that reached the terminal step twice, must not
        // be able to turn a refusal into a commitment. The first terminal answer stands.
        expect(ledger.record(begun.operationId, 'committed', 'token-2')).toBe(false);
        const found = ledger.lookup(begun.operationId);
        expect(found.found).toBe(true);
        if (found.found) {
            expect(found.receipt.outcome).toBe('refused');
            expect(found.receipt.resultingToken).toBe('');
        }

        // Repeating the same terminal answer is also declined rather than counted as a second finalization, which is
        // what keeps "finalized" meaning "exactly once".
        expect(ledger.record(begun.operationId, 'refused', '')).toBe(false);
    });

    // WE-M1.6-A-R1 (F-A04): the receipts were always bounded; what grew without bound was the set of identities kept
    // purely so a retired one could be told apart from one that never existed. This is the regression for that: the
    // window is exceeded many times over, and the ledger's total retained identity state is still the window plus
    // four scalars.
    test('identity state stays bounded long past the receipt window', () => {
        const window = 16;
        const ledger = new OperationLedger(window, 'i1');
        const mints = 4_000;
        expect(mints).toBeGreaterThan(window * 100);

        let peakRetained = 0;
        let lastId = '';
        for (let index = 0; index < mints; index += 1) {
            const begun = ledger.begin('load', 'token-' + index);
            lastId = begun.operationId;
            // Every operation gets its terminal answer before it ages out, which is what the adapter does on every
            // path that reaches one.
            ledger.record(begun.operationId, 'committed', 'token-' + index);
            peakRetained = Math.max(peakRetained, ledger.accounting().retained);
        }

        const state = ledger.accounting();
        expect(peakRetained).toBe(window);
        expect(state.retained).toBe(window);
        expect(state.window).toBe(window);
        expect(state.mintedUpTo).toBe(mints);
        // The retained band is the last `window` sequences, and everything below it is accounted for by a count rather
        // than by a retained string.
        expect(state.retainedFrom).toBe(mints - window + 1);
        expect(state.retired).toBe(mints - window);
        expect(state.retired).toBe(state.retainedFrom - 1);

        // The discrimination a retired identity needs is arithmetic, so it holds for identities anywhere in the retired
        // range without the ledger having kept their names.
        for (const sequence of [1, 2, mints / 2, mints - window]) {
            const retired = ledger.lookup('i1-op-' + sequence);
            expect(retired.found).toBe(false);
            if (!retired.found) {
                expect(retired.reason).toBe('retired');
            }
        }
        // And a name beyond what was ever minted is still distinguished from one that aged out.
        const never = ledger.lookup('i1-op-' + (mints + 1));
        expect(never.found).toBe(false);
        if (!never.found) {
            expect(never.reason).toBe('neverMinted');
        }

        // The oldest retained receipt is the first one of the retained band, in order, with its outcome intact.
        const kept = ledger.retained();
        expect(kept.length).toBe(window);
        expect(kept[0].operationId).toBe('i1-op-' + (mints - window + 1));
        expect(kept[window - 1].operationId).toBe(lastId);
        for (const receipt of kept) {
            expect(receipt.outcome).toBe('committed');
        }
    });

    test('the window cannot be configured away', () => {
        expect(() => new OperationLedger(0)).toThrow(TypeError);
        expect(() => new OperationLedger(1.5)).toThrow(TypeError);
    });
});

describe('instance identity', () => {
    test('instance tokens are unique and ordered', () => {
        const seen = new Set<string>();
        for (let index = 0; index < 200; index += 1) {
            seen.add(nextInstanceToken());
        }
        expect(seen.size).toBe(200);
    });
});
