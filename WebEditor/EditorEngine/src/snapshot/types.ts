// WE-M1.2: options for snapshot construction.
//
// The result type lives beside createSnapshot so that this module stays free of the Snapshot class:
// the snapshot depends on the options, never the other way round.
import { ModelLimitOverrides, WireLimitOverrides, ModelLimits, WireLimits } from '../validation/limits';
import { ColorValue } from '../model/kinds';
import { SnapshotAddress } from '../traversal/types';

export interface SnapshotOptions {
    /** Model-side resource limits, expressed as overrides so invalid settings stay distinct. */
    limits: ModelLimitOverrides | null;
    /** Wire-side limits, used when the snapshot's owned model is serialized through it. */
    wire: WireLimitOverrides | null;
    /** How many diagnostics a refused snapshot may carry. */
    maxDiagnostics: number;
    /**
     * The caller's revision for this snapshot, meaningful only inside its own document session. A
     * snapshot never derives a revision from another snapshot, and a revision is never an identity.
     */
    revision: number | null;
}

export interface SnapshotLimitSummary {
    maxNodes: number;
    maxDiagnostics: number;
    depthBound: number;
}

// WE-M1.4.2-R1 (CP03): the complete effective constraint records a published snapshot was built
// under. The published query surface stays the three-field SnapshotLimitSummary above, because the
// combined depthBound is not an invertible representation of the individual depth allowances. This
// record is reached only through the engine-owned accessor in the snapshot module, which proves the
// candidate is a published snapshot before it answers, so a JavaScript caller cannot name it, hand
// it a look-alike, or use it to reach the model the snapshot owns.
export interface EffectiveSnapshotConstraints {
    model: ModelLimits;
    wire: WireLimits;
    maxDiagnostics: number;
}

// WE-M1.3: the inline-content read the selection layer needs. A snapshot answers with frozen
// derived records it builds itself, never with the canonical objects it owns, so the selection
// layer can read inline content without weakening snapshot ownership and no mutable canonical
// object escapes through it. The records carry snapshot-qualified source addresses, which is what
// lets a selection fragment name where it came from.
export interface MarkOccurrenceRecord {
    readonly type: string;
    readonly style: string;
    readonly double: boolean;
    readonly href: string;
    readonly title: string;
    readonly target: string;
    readonly styleId: string | null;
    readonly color: ColorValue | null;
}

export interface InlineOccurrenceRecord {
    /** The authored position inside the block's own content collection. */
    readonly index: number;
    /** The snapshot-qualified address of the occurrence itself. */
    readonly address: SnapshotAddress;
    /** The canonical inline type ('text', 'lineBreak', 'image', an ext: name, ...). */
    readonly type: string;
    /** The authored kind, when the inline kind carries one. */
    readonly kind: string;
    /** The run's text. Empty for every non-text occurrence. */
    readonly text: string;
    /** The formatting marks authored on the run, in authored order. Empty for non-text runs. */
    readonly marks: MarkOccurrenceRecord[];
}

export interface InlineContentOutcome {
    status: string;
    /** The structural kind the address resolved to, so a caller can tell a block from an inline. */
    kind: string;
    /** The block's canonical type, or '' when the address did not resolve to a block. */
    blockType: string;
    /** The authored kind the block carries, when it carries one. */
    blockKind: string;
    occurrences: InlineOccurrenceRecord[];
}
