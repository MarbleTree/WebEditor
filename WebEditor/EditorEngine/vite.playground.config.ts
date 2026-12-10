// WE-M1.4-P.2-CP0 (WP2, D-P01-02): the Playground driver is published as its own ES-module bundle, and it *imports*
// the browser layer rather than containing a copy of it.
//
// The dependency direction is Playground -> shared browser module -> injected canonical engine. The engine still reaches
// the Playground only as a URL the Blazor page resolves and passes as an argument (playground/src/index.ts imports that
// URL), so the page, the browser layer and the Playground hold one engine module instance.
//
// The hook below is what makes that hold at build time. Every playground source file imports the browser layer as
// '../../browser/src/index'; the hook turns that into the external specifier '../browser/index.mjs', which resolves
// against the published Playground artifact's own location. From /js/playground/index.<fingerprint>.mjs that is
// /js/browser/index.mjs, and Blazor's generated import map (it emits one <script type="importmap"> into the page head,
// mapping every wwwroot JS asset's plain path to its fingerprinted path) rewrites that to the fingerprinted URL the
// page already imports directly. One specifier, one module record, one runtime.
//
// A bare specifier such as 'webeditor-browser' was considered and rejected: a document may hold only one import map,
// and Blazor already owns this page's, so the Playground could not add its own.
//
// TypeScript and vitest are untouched: they keep resolving '../../browser/src/index' to the real file on disk, which is
// what keeps standalone browser verification and the Playground on the same source module.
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
            entry: 'playground/src/index.ts',
            fileName: 'webeditor-playground',
            formats: ['esm'],
        },
        outDir: 'dist-playground',
        sourcemap: false,
    },
};

