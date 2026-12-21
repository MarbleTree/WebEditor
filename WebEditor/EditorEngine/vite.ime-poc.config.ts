// WE-M1.4-P.4.2b-R3 (Phase B): the IME proof-of-concept driver, published as its own ES-module bundle.
//
// The rule this page has to keep is the one the Playground already proved (D-P01-02): the browser layer is *imported*,
// never copied. Every ime-poc source file imports it as '../../browser/src/index', and the hook below turns that into
// the external specifier '../browser/index.mjs', which resolves against the published artifact's own location. From
// /js/ime-poc/index.<fingerprint>.mjs that is /js/browser/index.mjs - the same URL the Blazor page imports directly,
// and the same module record, so the proof-of-concept surfaces run against the one engine instance the page holds.
//
// That matters more here than anywhere else in the repository: the whole point of POC-B and POC-C is to observe the
// production editing lifecycle. A second copy of the editing layer would be measuring a copy.
//
// The artifact is development-only. It is published next to the Playground bundle and excluded from the production
// isolation check, exactly as the Playground is; nothing in the shipped editor references it.
export default {
    plugins: [
        {
            name: 'webeditor-shared-browser-module',
            enforce: 'pre',
            resolveId(source: string) {
                return source === '../../browser/src/index'
                    ? { id: '../browser/index.mjs', external: true }
                    : null;
            },
        },
    ],
    build: {
        lib: {
            entry: 'ime-poc/src/index.ts',
            fileName: 'webeditor-ime-poc',
            formats: ['esm'],
        },
        outDir: 'dist-ime-poc',
        sourcemap: false,
    },
};
