import { test, expect } from '@playwright/test';
import process from 'node:process';

test('Blazor host imports the compiled engine module through JS interop', async ({ page }) => {
    const baseUrl = process.env.BLAZOR_INTEROP_URL ?? 'http://127.0.0.1:8123';

    // The retry loop below needs more than Playwright's 30 s default, so raise the per-test allowance.
    test.setTimeout(120_000);

    // The engine module import happens inside the page through Blazor JS interop. When it fails the
    // page renders an empty placeholder and the only clue is the browser console, so capture it.
    const consoleLines: string[] = [];
    page.on('console', (msg) => consoleLines.push('[console] ' + msg.text));

    await page.goto(`${baseUrl}/engine-interop`);
    await page.waitForSelector('button[data-role="engine-load"]');

    // The page imports the engine module in OnAfterRenderAsync and only the @onclick handler re-renders
    // the placeholder, so a click that arrives while the import is still pending leaves it empty. Click
    // again until the module is in place; the assertion below still requires the exact ping string, so
    // an empty placeholder can never pass.
    let text = '';
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 3 && text === ''; attempt++) {
        await page.click('button[data-role="engine-load"]');
        try {
            await page.waitForFunction(
                () => {
                    const el = document.querySelector('[data-role="engine-ping"]');
                    return el !== null && el.textContent.length > 0;
                },
                { timeout: 8_000 },
            );
            lastError = null;
        } catch (error) {
            lastError = error as Error;
        }
        text = await page.evaluate(
            () => document.querySelector('[data-role="engine-ping"]')?.textContent ?? '',
        );
    }

    if (text === '') {
        // Separate the two possible faults: can the browser import the published module at all, or is the
        // Blazor interop path the one that fails? The static asset root serves the plain path too, so a
        // direct import isolates the module from the interop wiring.
        const probe = await page.evaluate(async () => {
            try {
                const assetPath = '/js/engine/index.mjs';
                const exports = await import(assetPath);
                const ping = (exports as unknown as { ping: () => string }).ping;
                return 'direct import OK; ping = ' + ping();
            } catch (error) {
                return 'direct import FAILED: ' + String(error);
            }
        });
        console.log(`[blazor-interop] the ping placeholder stayed empty; page console:\n${consoleLines.join('\n')}`);
        console.log('[blazor-interop] module probe: ' + probe);

        // The resource-timing entries name the fingerprinted URL Blazor actually requested, which is the
        // only way to see the asset URL the compiled component resolved.
        const resources = await page.evaluate(() =>
            performance.getEntriesByType('resource')
                .map((entry) => entry.name + ' -> ' + String((entry as { responseStatus?: number; }).responseStatus ?? '?'))
                .join('\n'),
        );
        console.log('[blazor-interop] fetched resources:\n' + resources);
        console.log('[blazor-interop] interop DOM: ' + await page.content());
        if (lastError !== null) {
            throw lastError;
        }
    }

    expect(text).toMatch(/^@marbletree\/webeditor-engine@2\.0\.0\+WE-M1\.1$/);
});
