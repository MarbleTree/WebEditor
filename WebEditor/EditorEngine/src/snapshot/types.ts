// WE-M1.2: options for snapshot construction.
//
// The result type lives beside createSnapshot so that this module stays free of the Snapshot class:
// the snapshot depends on the options, never the other way round.
import { ModelLimitOverrides, WireLimitOverrides } from '../validation/limits';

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
