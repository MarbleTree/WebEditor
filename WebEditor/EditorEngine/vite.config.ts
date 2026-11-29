// The engine is published as one deterministic ES-module bundle so the Blazor host
// can import a single stable URL through Playwright/JS interop.
export default {
    build: {
        lib: {
            entry: 'src/index.ts',
            name: 'webeditor-engine',
            formats: ['esm'],
        },
        outDir: 'dist',
        sourcemap: false,
    },
};
