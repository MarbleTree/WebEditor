import { test, expect } from '@playwright/test';
import process from 'node:process';

test('Blazor host imports the compiled engine module through JS interop', async ({ page }) => {
    const baseUrl = process.env.BLAZOR_INTEROP_URL ?? 'http://127.0.0.1:8123';

    // The engine module import happens inside the page through Blazor JS interop. When it fails the
    // page renders an empty placeholder and the only clue is the browser console, so capture it.
    const consoleLines: string[] = [];
    page.on('console', (msg) => consoleLines.push('[console] ' + msg.text));

    await page.goto(`${baseUrl}/engine-interop`);
    await page.waitForSelector('button[data-role="engine-load"]');

    // The page imports the engine module in OnAfterRenderAsync and only the @onclick handler re-renders
    // the placeholder, so a click that arrives while the import is still pending leaves it empty. On a
    // slow host that is exactly what happens, so click again until the module is in place; the assertion
    // below still requires the exact ping string, so an empty placeholder can never pass.
    let text = '';
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 5 && text === ''; attempt++) {
        await page.click('button[data-role="engine-load"]');
        try {
            await page.waitForFunction(
                () => {
                    const el = document.querySelector('[data-role="engine-ping"]');
                    return el !== null && el.textContent.length > 0;
                },
                { timeout: 10_000 },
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
        console.log(`[blazor-interop] the ping placeholder stayed empty; page console:\n${consoleLines.join('\n')}`);
        console.log('[blazor-interop] interop DOM: ' + await page.content());
        if (lastError !== null) {
            throw lastError;
        }
    }

    expect(text).toMatch(/^@marbletree\/webeditor-engine@2\.0\.0\+WE-M1\.1$/);
});
