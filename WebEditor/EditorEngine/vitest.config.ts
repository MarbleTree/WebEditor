// Unit tests live only under tests/; browser specs under e2e/ are run by Playwright.
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['tests/**/*.test.ts'],
    },
});
