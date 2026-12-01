import { defineConfig } from '@playwright/test';

// Driven by tools/run-blazor-interop.mjs, which starts the Blazor host first.
export default defineConfig({
    testDir: './e2e/blazor',
    use: {
        browserName: 'chromium',
        headless: true,
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
});
