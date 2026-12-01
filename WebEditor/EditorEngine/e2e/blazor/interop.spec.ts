import { test, expect } from '@playwright/test';
import process from 'node:process';

test('Blazor host imports the compiled engine module through JS interop', async ({ page }) => {
    const baseUrl = process.env.BLAZOR_INTEROP_URL ?? 'http://127.0.0.1:8123';

    await page.goto(`${baseUrl}/engine-interop`);
    await page.waitForSelector('button[data-role="engine-load"]');
    await page.click('button[data-role="engine-load"]');

    await page.waitForFunction(
        () => {
            const el = document.querySelector('[data-role="engine-ping"]');
            return el !== null && el.textContent.length > 0;
        },
        { timeout: 20_000 },
    );

    const text = await page.evaluate(
        () => document.querySelector('[data-role="engine-ping"]')?.textContent ?? '',
    );

    expect(text).toMatch(/^@marbletree\/webeditor-engine@2\.0\.0\+WE-M1\.1$/);
});
