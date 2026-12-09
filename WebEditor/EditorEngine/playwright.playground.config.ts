import { defineConfig } from '@playwright/test';

// WE-M1.4-P.1 (WP5): driven by tools/run-playground.mjs, which builds the host with the development tooling
// enabled, starts it, and stops it again. The specs click the page's real controls; they never call the
// Playground module directly, except in the one case that deliberately imports the browser artifact itself.
export default defineConfig({
    testDir: './e2e/playground',
    use: {
        browserName: 'chromium',
        headless: true,
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
});
