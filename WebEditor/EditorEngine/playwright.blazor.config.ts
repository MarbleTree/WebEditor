// Driven by tools/run-blazor-interop.mjs, which starts the Blazor host first.
export default {
    testDir: './e2e/blazor',
    testRunner: 'v2',
    runTestsPerTest: 1,
    browser: 'chromium',
    headless: true,
};
