import { test, expect } from '@playwright/test';
import process from 'node:process';

const enginePing = '@marbletree/webeditor-engine@2.0.0+WE-M1.3';
const engineModuleUrl = /\/js\/engine\/[^/?]+\.mjs(?:\?.*)?$/;

for (const delayedImport of [false, true]) {
    test(`Blazor host imports the compiled engine module through JS interop (${delayedImport ? 'delayed import' : 'normal startup'})`, async ({ page }) => {
        test.setTimeout(90_000);
        const baseUrl = process.env.BLAZOR_INTEROP_URL ?? 'http://127.0.0.1:8123';
        const importGate = Promise.withResolvers<void>();
        let importRequested = false;

        page.on('console', (message) => console.log(`[browser:${message.type()}] ${message.text()}`));
        page.on('pageerror', (error) => console.error(`[browser:error] ${error.message}`));
        page.on('requestfailed', (request) => console.error(`[browser:requestfailed] ${request.url()}: ${request.failure()?.errorText}`));

        if (delayedImport) {
            await page.route(engineModuleUrl, async (route) => {
                importRequested = true;
                await importGate.promise;
                await route.continue();
            });
        }

        try {
            await page.goto(`${baseUrl}/engine-interop`, { waitUntil: 'domcontentloaded' });
            const button = page.locator('button[data-role="engine-load"]');
            const ping = page.locator('[data-role="engine-ping"]');
            const count = page.locator('[data-role="engine-ping-count"]');

            if (delayedImport) {
                await expect.poll(() => importRequested, { timeout: 30_000 }).toBe(true);
                await expect(button).toBeDisabled();
                await expect(ping).toHaveText('');
                await expect(count).toHaveText('0');
                importGate.resolve();
            }

            // Initialization must render without a click, even when the module arrives late.
            await expect(ping).toHaveText(enginePing, { timeout: 30_000 });
            await expect(count).toHaveText('1');
            await expect(button).toBeEnabled();

            await button.click();
            await expect(count).toHaveText('2');
            await expect(ping).toHaveText(enginePing);
        } finally {
            importGate.resolve();
        }
    });
}
