// WE-M1.3: the snapshot's inline-content read.
//
// The selection layer needs the inline occurrences of one container without reaching into the model
// a snapshot owns, so the snapshot answers with frozen derived records it builds itself: the
// canonical objects behind them never leave the snapshot, and the query surface that calls this
// reader checks ownership first. Nothing here serializes derived editor state into DJSON, and
// nothing here reparses the document: one address resolves to one container's own occurrences.
import { ColorValue } from '../model/kinds';
import { DocumentModel } from '../model/kinds';
import { InlineContentOutcome, InlineOccurrenceRecord, MarkOccurrenceRecord } from './types';
import { ResolvedPath, resolvePathValue } from '../traversal/address';
import { AddressStep, StructuralPath, frozenSnapshotAddress, frozenStep } from '../traversal/types';

/** A frozen copy of one authored mark, keeping the payload the formatting context needs. */
function frozenMark(candidate: unknown): MarkOccurrenceRecord {
    const record = candidate as Record<string, unknown>;
    const styleId = record.styleId;
    const payload = record.value;
    let color: ColorValue | null = null;

    if (typeof payload === 'object' && payload !== null) {
        const source = payload as Record<string, unknown>;
        const tint = source.tint;

        color = Object.freeze({
            kind: typeof source.kind === 'string' ? (source.kind as string) : '',
            hex: typeof source.hex === 'string' ? (source.hex as string) : '',
            theme: typeof source.theme === 'string' ? (source.theme as string) : '',
            tint: typeof tint === 'number' ? tint : 0,
        }) as unknown as ColorValue;
    }

    return Object.freeze({
        type: typeof record.type === 'string' ? (record.type as string) : '',
        style: typeof record.style === 'string' ? (record.style as string) : '',
        double: record.double === true,
        href: typeof record.href === 'string' ? (record.href as string) : '',
        title: typeof record.title === 'string' ? (record.title as string) : '',
        target: typeof record.target === 'string' ? (record.target as string) : '',
        styleId: typeof styleId === 'string' ? (styleId as string) : null,
        color,
    }) as unknown as MarkOccurrenceRecord;
}

/**
 * The inline occurrences of the block the address names, in authored order. The address is proved
 * against the snapshot's own model first, so a malformed or absent location answers with the status
 * direct resolution gives rather than an empty list a caller could mistake for an empty paragraph.
 */
export function inlineContentOf(model: DocumentModel, snapshotId: string, path: StructuralPath, depthBound: number): InlineContentOutcome {
    const resolved: ResolvedPath = resolvePathValue(model, path, depthBound);

    if (resolved.status !== 'found') {
        return { status: resolved.status, kind: '', blockType: '', blockKind: '', occurrences: [] };
    }

    const block = resolved.value as Record<string, unknown>;
    const blockType = typeof block.type === 'string' ? (block.type as string) : '';
    const content = block.content;

    const blockKind = typeof block.kind === 'string' ? (block.kind as string) : '';

    if (resolved.kind !== 'block' || !Array.isArray(content)) {
        return { status: 'found', kind: resolved.kind, blockType, blockKind, occurrences: [] };
    }

    const steps = path as AddressStep[];
    const occurrences: InlineOccurrenceRecord[] = [];

    for (let index = 0; index < content.length; index += 1) {
        const item = content[index] as Record<string, unknown>;
        const marks = item.marks;
        const frozenMarks: MarkOccurrenceRecord[] = [];

        if (Array.isArray(marks)) {
            for (let mark = 0; mark < marks.length; mark += 1) {
                frozenMarks.push(frozenMark(marks[mark]));
            }
        }

        Object.freeze(frozenMarks);

        occurrences.push(Object.freeze({
            index,
            address: frozenSnapshotAddress(snapshotId, steps.concat([frozenStep('content', index)])),
            type: typeof item.type === 'string' ? (item.type as string) : '',
            kind: typeof item.kind === 'string' ? (item.kind as string) : '',
            text: typeof item.text === 'string' ? (item.text as string) : '',
            marks: frozenMarks,
        }) as unknown as InlineOccurrenceRecord);
    }

    Object.freeze(occurrences);

    return { status: 'found', kind: resolved.kind, blockType, blockKind, occurrences };
}
