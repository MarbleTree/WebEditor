// WE-M1.5-A (WP5): the bounded grouping policy.
//
// This module defines and evaluates the policy only. WE-M1.5-A does not wire grouping into a browser session -
// that arrives with WE-M1.5-C, which supplies the kind of each accepted transaction and the elapsed duration
// between them. The engine never reads a clock of its own: every grouping decision is a pure function of the
// policy, the previous accepted transaction and a caller-supplied duration, so the same inputs always give the
// same boundary (AD-10 determinism, and the reason WP6 can test grouping without a timer).
//
// Grouping affects the undo boundary only. The browser integration must still apply each accepted transaction
// immediately; a group is a record of what was already applied, never a batch that has yet to be.
import { Finding, SEVERITY_ERROR } from '../validation/diagnostics';
import { GROUPING_DECISION, GROUPING_REASON, GROUP_KIND } from './types';

/** The keys a grouping policy record may carry. */
export const GROUPING_LIMIT_KEYS = ['maxGroupLength', 'inactivityIntervalMs'];

/**
 * The ceilings of the grouping policy. `maxGroupLength` shares the accepted command ceiling so a group can never
 * outgrow the transaction budget that already bounds one command batch; the interval ceiling keeps an idle
 * boundary from being set so long that it is effectively no boundary at all.
 */
export const GROUPING_CEILINGS = {
    maxGroupLength: 4096,
    inactivityIntervalMs: 60_000,
};

/**
 * The initial proposed defaults. These are mine, not the review's: the review fixed the retention allowances
 * but left the grouping policy's numbers open, so they are recorded here as proposed and are the values WE-M1.5-C
 * must confirm against real typing cadence before they harden.
 */
export const GROUPING_DEFAULTS = {
    maxGroupLength: 64,
    inactivityIntervalMs: 1_500,
};

export interface GroupingPolicy {
    maxGroupLength: number;
    inactivityIntervalMs: number;
}

/** The previous accepted transaction, as far as grouping is concerned. */
export interface GroupingPrevious {
    kind: string;
    groupLength: number;
}

/** The transaction now being placed. */
export interface GroupingCurrent {
    kind: string;
}

export interface GroupingEvaluation {
    /** `continue` places this transaction in the open group; `new-group` starts one; `refused` places nothing. */
    decision: string;
    /** Why the decision was made, from `GROUPING_REASON`. */
    reason: string;
    /** The kind being placed. */
    kind: string;
    /** The length of the group this transaction lands in, counting this transaction. */
    groupLength: number;
    diagnostics: Finding[];
}

/**
 * Evaluate one placement. The ordering is fixed and documented, because WP6 tests each branch by name:
 *
 *   1. an unrecognised kind is refused - grouping cannot be decided for a kind the contract does not name;
 *   2. no previous transaction opens the first group;
 *   3. a kind that cannot coalesce opens a new group;
 *   4. a kind change opens a new group;
 *   5. a malformed duration is refused rather than ignored;
 *   6. a duration past the inactivity interval opens a new group;
 *   7. a full group opens a new group;
 *   8. otherwise the open group continues.
 *
 * A duration exactly equal to the interval continues: the interval is the point *past* which a boundary forms.
 * A null duration means the caller supplied no evidence of elapsed time, so the interval rule is not evaluated
 * and the group continues subject to `maxGroupLength` alone.
 */
export function evaluateGrouping(
    policy: GroupingPolicy,
    previous: GroupingPrevious | null,
    current: GroupingCurrent,
    elapsedMs: number | null,
): GroupingEvaluation {
    const kind = current.kind;
    if (kind !== GROUP_KIND.typing && kind !== GROUP_KIND.deletion && kind !== GROUP_KIND.formatting
        && kind !== GROUP_KIND.paste && kind !== GROUP_KIND.split && kind !== GROUP_KIND.merge
        && kind !== GROUP_KIND.navigation && kind !== GROUP_KIND.selection && kind !== GROUP_KIND.single) {
        return {
            decision: GROUPING_DECISION.refused,
            reason: 'kind-unknown',
            kind: typeof kind === 'string' ? kind : '',
            groupLength: 0,
            diagnostics: [{
                code: 'history.groupInvalid',
                severity: SEVERITY_ERROR,
                message: 'the grouping kind ' + JSON.stringify(kind).slice(0, 64) + ' is not one the history contract names, so no boundary can be decided for it.',
                path: null,
            }],
        };
    }

    if (previous === null) {
        return { decision: GROUPING_DECISION.newGroup, reason: GROUPING_REASON.first, kind, groupLength: 1, diagnostics: [] };
    }

    if (kind !== GROUP_KIND.typing && kind !== GROUP_KIND.deletion) {
        return { decision: GROUPING_DECISION.newGroup, reason: GROUPING_REASON.kindNotContinuable, kind, groupLength: 1, diagnostics: [] };
    }

    if (previous.kind !== kind) {
        return { decision: GROUPING_DECISION.newGroup, reason: GROUPING_REASON.kindChanged, kind, groupLength: 1, diagnostics: [] };
    }

    if (elapsedMs !== null && (typeof elapsedMs !== 'number' || !Number.isSafeInteger(elapsedMs) || elapsedMs < 0)) {
        return {
            decision: GROUPING_DECISION.refused,
            reason: GROUPING_REASON.intervalInvalid,
            kind,
            groupLength: 0,
            diagnostics: [{
                code: 'history.groupInvalid',
                severity: SEVERITY_ERROR,
                message: 'the elapsed duration must be a whole number of milliseconds at or above zero; the supplied value ' + describeDuration(elapsedMs) + ' cannot decide a boundary.',
                path: null,
            }],
        };
    }

    if (elapsedMs !== null && elapsedMs > policy.inactivityIntervalMs) {
        return { decision: GROUPING_DECISION.newGroup, reason: GROUPING_REASON.inactive, kind, groupLength: 1, diagnostics: [] };
    }

    if (previous.groupLength + 1 > policy.maxGroupLength) {
        return { decision: GROUPING_DECISION.newGroup, reason: GROUPING_REASON.groupFull, kind, groupLength: 1, diagnostics: [] };
    }

    return { decision: GROUPING_DECISION.continue, reason: GROUPING_REASON.kindContinues, kind, groupLength: previous.groupLength + 1, diagnostics: [] };
}

function describeDuration(value: unknown): string {
    if (typeof value === 'number') {
        return Number.isSafeInteger(value) ? String(value) : 'the non-integer number ' + String(value);
    }

    if (typeof value === 'string') {
        return 'the string ' + JSON.stringify(value).slice(0, 64);
    }

    if (typeof value === 'boolean') {
        return 'the boolean ' + String(value);
    }

    return 'a value of type ' + (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value);
}

/** The policy `createHistory` and the future session integration resolve, in the engine's usual ordering. */
export function normalizeGroupingPolicy(options: unknown): {
    ok: boolean;
    policy: GroupingPolicy;
    diagnostics: Finding[];
} {
    if (options === null || options === undefined) {
        return { ok: true, policy: { maxGroupLength: GROUPING_DEFAULTS.maxGroupLength, inactivityIntervalMs: GROUPING_DEFAULTS.inactivityIntervalMs }, diagnostics: [] };
    }

    if (typeof options !== 'object' || Array.isArray(options)) {
        return {
            ok: false,
            policy: { ...GROUPING_DEFAULTS },
            diagnostics: [{
                code: 'settings.invalid',
                severity: SEVERITY_ERROR,
                message: 'a grouping policy must be a record; a value of type ' + (Array.isArray(options) ? 'array' : typeof options) + ' is refused.',
                path: null,
            }],
        };
    }

    const record = options as Record<string, unknown>;
    const unknownKeys = Object.keys(record).filter((key) => GROUPING_LIMIT_KEYS.indexOf(key) === -1);
    if (unknownKeys.length > 0) {
        return {
            ok: false,
            policy: { ...GROUPING_DEFAULTS },
            diagnostics: [{
                code: 'settings.invalid',
                severity: SEVERITY_ERROR,
                message: 'a grouping policy carries the unrecognised ' + unknownKeys.join(', ') + '; only ' + GROUPING_LIMIT_KEYS.join(', ') + ' are accepted.',
                path: null,
            }],
        };
    }

    const faults: Finding[] = [];
    const resolved: GroupingPolicy = {
        maxGroupLength: GROUPING_DEFAULTS.maxGroupLength,
        inactivityIntervalMs: GROUPING_DEFAULTS.inactivityIntervalMs,
    };
    const check = (key: string, value: unknown, ceiling: number, apply: (n: number) => void): void => {
        if (value === undefined || value === null) {
            return;
        }

        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > ceiling) {
            faults.push({
                code: 'validation.settingsInvalid',
                severity: SEVERITY_ERROR,
                message: key + ' must be an integer between 1 and ' + ceiling + '; the supplied value ' + describeDuration(value) + ' is refused rather than replaced by a default.',
                path: null,
            });
            return;
        }

        apply(value);
    };

    check('maxGroupLength', record.maxGroupLength, GROUPING_CEILINGS.maxGroupLength, (n) => { resolved.maxGroupLength = n; });
    check('inactivityIntervalMs', record.inactivityIntervalMs, GROUPING_CEILINGS.inactivityIntervalMs, (n) => { resolved.inactivityIntervalMs = n; });

    if (faults.length > 0) {
        return { ok: false, policy: { ...GROUPING_DEFAULTS }, diagnostics: faults };
    }

    return { ok: true, policy: Object.freeze(resolved) as GroupingPolicy, diagnostics: [] };
}
