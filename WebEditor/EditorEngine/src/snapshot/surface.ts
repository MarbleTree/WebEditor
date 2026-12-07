// WE-M1.4.5: the narrow read surface the selection and mutation layers actually consume.
//
// A published snapshot offers the full query surface. Nothing below that surface is reachable from the
// selection layer or from a mutation primitive, so those layers ask for the surface rather than for a
// snapshot: they cannot serialize a document, read its registry index or reach its owned model through a
// parameter they were handed. The same interface is what lets a transaction resolve coordinates against a
// private working view instead of a published snapshot (WE-M1.4.5 section 7), without a second authoritative
// document representation: the view is a resolution facility, never a published one.
import { SnapshotLimitSummary, InlineContentOutcome } from './types';
import { WalkOptions, TraversalResult, SnapshotAddress } from '../traversal/types';
import { ContentIndexHandle, LookupResult } from '../identity/types';
import { ReferenceEdge } from '../references/types';

export interface SnapshotSurface {
    /** The opaque identity of the state. Addresses are qualified with it, so a foreign address is refused. */
    readonly identity: string;
    readonly limits: SnapshotLimitSummary;
    walk(options: WalkOptions | null): TraversalResult;
    findById(id: string, foreign: ContentIndexHandle | null): LookupResult;
    inlineContentOf(address: SnapshotAddress): InlineContentOutcome;
    referenceEdges(): ReferenceEdge[];
}
