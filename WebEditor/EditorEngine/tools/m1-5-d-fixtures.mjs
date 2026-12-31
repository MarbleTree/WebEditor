// WE-M1.5-D (WP4, WP5): the workload fixtures, shared by the engine measurement tool and the browser measurement tool.
//
// Both tools measure the same five shapes, and the two evidence files are only comparable when they describe the same
// bytes. The generators therefore live here once; each tool records the fixture's digest beside its own figures, so a
// drift between the two runs is visible in the evidence rather than assumed away.
//
// The five workloads are the established reproducible shapes, reused from the accepted measurement tools rather than
// re-invented:
//
//   1. sparse prose, roughly 30 000 characters          (sparseDocument, as in the accepted retention tool)
//   2. sparse prose, roughly 60 000 characters
//   3. run/mark-heavy prose, roughly 30 000 characters   (formattedDocument)
//   4. run/mark-heavy prose, roughly 60 000 characters
//   5. the established roughly 6 003-node formatted stress shape (formattedRuns(2000), as in measure-m1-4-2)
//
// The product-owner practical target is ten to twenty letter-size pages. These fixtures are described by their measured
// character, paragraph, run, mark, canonical-byte and structural-node counts, which is what was actually produced. None
// of them is represented as an exact physical page count, and nothing here converts a character count into one.

export const HEAD = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[';
export const TAIL = ']}]}';

export const WORDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'kilo', 'lima', 'mike'];

export function paragraph(id, contentJson) {
    return '{"id":"' + id + '","type":"paragraph","content":' + contentJson + '}';
}

export function wordRun(target) {
    let text = '';
    let word = 0;
    while (text.length < target) {
        text += WORDS[word % WORDS.length] + ' ';
        word += 1;
    }
    return text.trim();
}

// Sparse prose: one long run per paragraph, so the node count stays low and the payload carries the text.
export function sparseDocument(targetChars) {
    const blocks = [];
    let total = 0;
    while (total < targetChars) {
        const text = wordRun(180);
        blocks.push(paragraph('p' + blocks.length, '[{"text":' + JSON.stringify(text) + '}]'));
        total += text.length;
    }
    return HEAD + blocks.join(',') + TAIL;
}

// Heavily formatted prose: four marked runs per paragraph, so the same text costs several times the nodes.
export function formattedDocument(targetChars) {
    const blocks = [];
    let total = 0;
    for (let index = 0; total < targetChars; index += 1) {
        const runs = [];
        for (let run = 0; run < 4; run += 1) {
            const text = wordRun(45);
            runs.push('{"text":' + JSON.stringify(text) + ',"marks":["bold"]}');
            total += text.length;
        }
        blocks.push(paragraph('p' + index, '[' + runs.join(',') + ']'));
    }
    return HEAD + blocks.join(',') + TAIL;
}

// The established formatted stress shape: one paragraph, 4 000 runs, half of them marked.
export function stressDocument() {
    const runs = [];
    for (let index = 0; index < 2000; index += 1) {
        runs.push('{"text":"run' + index + '","marks":["bold"]}');
        runs.push('{"text":"plain' + index + '"}');
    }
    return HEAD + paragraph('p0', '[' + runs.join(',') + ']') + TAIL;
}

/** The fixture's own measured identity: what it actually contains, counted from the document rather than asserted. */
export function describeFixture(source) {
    const parsed = JSON.parse(source);
    let characters = 0;
    let paragraphs = 0;
    let runs = 0;
    let markedRuns = 0;
    for (const section of parsed.sections) {
        for (const block of section.blocks) {
            paragraphs += 1;
            for (const run of block.content) {
                runs += 1;
                characters += run.text.length;
                if ((run.marks ?? []).length > 0) markedRuns += 1;
            }
        }
    }
    return { characters, paragraphs, runs, markedRuns };
}

/** The five workloads, in the order the review named them. */
export const WORKLOADS = [
    { name: 'sparse prose ~30 000 characters', source: sparseDocument(30_000) },
    { name: 'sparse prose ~60 000 characters', source: sparseDocument(60_000) },
    { name: 'run/mark-heavy prose ~30 000 characters', source: formattedDocument(30_000) },
    { name: 'run/mark-heavy prose ~60 000 characters', source: formattedDocument(60_000) },
    { name: 'formatted stress shape, 4 000 runs', source: stressDocument() },
];
