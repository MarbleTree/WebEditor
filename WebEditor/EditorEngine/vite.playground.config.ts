// WE-M1.4-P.1 (WP1, Q-P05): the Playground driver is published as its own ES-module bundle.
//
// The Playground artifact contains the browser layer it drives, and contains no engine code: the engine reaches it
// only as a URL the Blazor page resolves and passes as an argument (playground/src/index.ts imports that URL), so
// the page, the browser layer and the Playground all hold the one published engine module instance.
//
// Recorded decision: the browser layer is bundled in rather than imported by URL here. The browser artifact is
// published separately (dist-browser) as the reusable development artifact, and the Playground page loads only this
// one, so no page ever holds two copies of the browser layer.
export default {
    build: {
        lib: {
            entry: 'playground/src/index.ts',
            fileName: 'webeditor-playground',
            formats: ['esm'],
        },
        outDir: 'dist-playground',
        sourcemap: false,
    },
};
