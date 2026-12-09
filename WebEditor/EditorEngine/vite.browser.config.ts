// WE-M1.4-P.1 (WP1, Q-P05): the browser editing layer is published as its own ES-module bundle.
//
// It is deliberately a separate artifact from the accepted engine bundle, which stays byte-for-byte unchanged.
// There is no `rollupOptions.external` here because the layer never imports the engine at all: the engine is
// injected by URL (browser/src/engine.ts holds only `import type` references, which erase at build time), so
// "do not bundle a second engine instance" holds by construction rather than through a build-time rewrite.
export default {
    build: {
        lib: {
            entry: 'browser/src/index.ts',
            fileName: 'webeditor-browser',
            formats: ['esm'],
        },
        outDir: 'dist-browser',
        sourcemap: false,
    },
};
