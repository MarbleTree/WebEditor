// WE-M1.2: the authored content id index.
//
// The index maps an authored id to the structural address of the occurrence that authored it. It
// never invents an id, never renumbers one and never replaces one: a structure that authors no id
// (an inline item, a mark) simply contributes nothing. A duplicate is reported with the existing
// validation code and refused, which is the same rule the validator applies; the index exists to
// make lookup deterministic, not to relax the contract.
import { TraversalNode, SnapshotAddress, addressText } from '../traversal/types';
import { DiagnosticSink, SEVERITY_ERROR, boundedKey, boundedPath } from '../validation/diagnostics';

export interface ContentIndexOutcome {
    /** Authored id to the snapshot-qualified location of the occurrence that authored it. */
    index: Map<string, SnapshotAddress>;
    duplicates: number;
    overBudget: boolean;
}

export function buildContentIndex(nodes: TraversalNode[], maxEntries: number, sink: DiagnosticSink): ContentIndexOutcome {
    const index = new Map<string, SnapshotAddress>();
    let duplicates = 0;
    let overBudget = false;

    for (let step = 0; step < nodes.length; step += 1) {
        const node = nodes[step];

        if (node.contentId.length === 0) {
            continue;
        }

        const existing = index.get(node.contentId);

        if (existing !== undefined) {
            duplicates += 1;
            sink.add(
                'validation.duplicateId',
                SEVERITY_ERROR,
                'the content id ' + boundedKey(node.contentId) + ' is authored at ' + addressText(existing.path) + ' and again at ' + addressText(node.address.path) + '; no id is renumbered and no second entry is invented.',
                boundedPath(addressText(node.address.path)),
            );
            continue;
        }

        if (index.size >= maxEntries) {
            overBudget = true;
            sink.add(
                'validation.limit-exceeded',
                SEVERITY_ERROR,
                'the document authors more identity-bearing structures than the configured allowance permits; the content index stopped at ' + boundedKey(node.contentId) + '.',
                boundedPath(addressText(node.address.path)),
            );
            break;
        }

        index.set(node.contentId, node.address);
    }

    return { index, duplicates, overBudget };
}
