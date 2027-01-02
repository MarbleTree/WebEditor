// WE-M1.6-A (WP1): the response-budget machinery, relocated from the Playground host into the shared browser layer.
//
// CP0 reviewed these fitters as Playground code, and they stayed there because the Playground was the only thing that
// measured a browser-to-host response. The production adapter changes that: a document transfer publishes chunk
// messages across the same interop transport, and the size of each one has to be derived from the actual serialized
// protocol envelope rather than from a fixed raw payload size. That measurement belongs to the layer that owns the
// transport contract, not to one of its two consumers, so it moves here and the Playground keeps importing it.
//
// This is a relocation, not a rewrite. The functions are the accepted ones, unchanged in behaviour, and the Playground
// host re-exports them so `playground/tests/response-budget.test.ts` and `playground/tests/host.test.ts` keep passing
// against the same figures they were written against (ImplementationPlan A-6: accepted suites pass with behaviour
// unchanged).

import { serializedBytes, escapeByteFor } from './limits';

/**
 * The widest a JSON number for a safe integer can be.
 *
 * A fitter reserves one of these per counter it writes *after* the measurement (`findingsOmitted`, `responseBytes`,
 * `chunksOmitted`), because the counter's final width is not known when the envelope is measured. Reserving the widest
 * case is what makes the reported size an upper bound on the envelope as published rather than an estimate of it.
 */
export const COUNTER_DIGITS = 19;

/**
 * The fixed cost the published response envelope adds on top of the record the fitters measure.
 *
 * A response is never only the record: the host wraps it in `{ kind, ... }` or `{ kind, name: record }`, and that
 * wrapper is part of what crosses the interop boundary. Measuring it by building the envelope around a minimal
 * payload and subtracting the minimal payload gives the exact wrapper cost under the same encoder the fitters use,
 * because the wrapper text does not depend on the payload. `key === null` means the response fields are spread
 * into the same object as the discriminator, which costs the same as naming a wrapper field.
 */
export function wrapperBytes(kind: string, key: string | null): number {
    const payload = { probe: '' };
    const envelope = key === null
        ? { kind, probe: '' }
        : { kind, [key]: payload };
    return serializedBytes(envelope) - serializedBytes(payload);
}

/**
 * Trim a findings array to the aggregate response budget.
 *
 * The envelope is measured with an empty findings array and then grown item by item against the serialized encoding,
 * so a response can never exceed the budget no matter how many findings the boundary produced. What did not fit is
 * counted rather than left implicit. The two counters are written after the measurement, so their final width is
 * reserved up front: a safe integer is at most 19 digits, which makes the reported size an upper bound on the
 * envelope as published rather than an estimate of it.
 *
 * CP0 C03: `wrapper` is the fixed cost of the envelope this record is published inside, so `responseBytes` bounds
 * the complete browser-to-host response rather than only the record within it. The return value says whether the
 * complete response fits; a caller told it does not must publish a bounded refusal instead of this record.
 */
export function fitFindingsList(
    envelope: { findings: unknown[]; findingsOmitted: number; responseBytes: number },
    budget: number,
    wrapper = 0,
): boolean {
    const supplied = envelope.findings;
    const kept: unknown[] = [];
    envelope.findings = kept;

    let serialized = serializedBytes(envelope) + 2 * COUNTER_DIGITS + wrapper;
    for (let index = 0; index < supplied.length; index += 1) {
        const cost = serializedBytes(supplied[index]) + (kept.length === 0 ? 0 : 1);
        if (serialized + cost > budget) {
            break;
        }
        kept.push(supplied[index]);
        serialized += cost;
    }

    envelope.findingsOmitted = supplied.length - kept.length;
    envelope.responseBytes = serialized;
    return serialized <= budget;
}

/**
 * Cut a long text field to the aggregate response budget, measured in serialized bytes.
 *
 * The inspector allowance bounds that view by characters, which is the right unit for what a developer reads and the
 * wrong unit for what the transport carries: the interop encoder turns markup and non-ASCII text into six bytes per
 * code unit, so a view inside the character allowance can still be several times the byte budget. The cut is made at
 * the largest prefix the budget can carry and the characters it left out are counted, not dropped silently.
 *
 * CP0 C03: `wrapper` is the fixed cost of the envelope this record is published inside, and the return value says
 * whether the complete response fits. When it does not, shortening the text field cannot rescue the record: the
 * caller must publish a bounded refusal instead.
 */
export function fitTextResponse(
    envelope: { text: string; charsOmitted: number; responseBytes: number },
    budget: number,
    wrapper = 0,
): boolean {
    // The envelope is measured with the text removed, so what is left is the fixed cost of the record itself plus the
    // widest the two counters written after the measurement can be, plus the envelope published around it.
    const overhead = serializedBytes({ ...envelope, text: '' }) + 2 * COUNTER_DIGITS + wrapper;
    const allowed = budget - overhead;

    let used = 0;
    let cut = 0;
    for (let index = 0; index < envelope.text.length; index += 1) {
        const cost = escapeByteFor(envelope.text.charCodeAt(index));
        if (used + cost > allowed) {
            break;
        }
        used += cost;
        cut += 1;
    }

    // A cut that lands between the halves of a surrogate pair would publish half a character, so it is pulled back
    // one code unit; the six bytes that high half would have cost are given back.
    if (cut > 0 && cut < envelope.text.length) {
        const last = envelope.text.charCodeAt(cut - 1);
        if (last >= 0xd800 && last <= 0xdbff) {
            cut -= 1;
            used -= 6;
        }
    }

    envelope.charsOmitted = envelope.text.length - cut;
    envelope.text = envelope.text.slice(0, cut);
    envelope.responseBytes = overhead + used;
    return overhead <= budget;
}
